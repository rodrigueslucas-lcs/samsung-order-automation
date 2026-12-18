const fs = require('node:fs'); const path = require('node:path');
const { runKeepAliveCycle, MARKET_SLOTS } = require('../utils/authKeepAliveRunner.cjs');
const { publisherEnvironment } = require('../utils/jenkinsPublisherConfig.cjs');
const { jenkinsBuildsIdle, availableAuthMarkets } = require('../utils/authJenkinsActivity.cjs');
const { beginCycle } = require('../utils/authOperationsStore.cjs');
const { missedMarkets, replaceMarkets } = require('../utils/authMissedCycle.cjs');
const { writeJsonAtomically } = require('../utils/atomicJson');
function parseArgs(argv, env = process.env) {
  let publish = env.AUTH_KEEPALIVE_PUBLISH !== '0';
  let environment = env.AUTH_KEEPALIVE_ENVIRONMENT || env.ENVIRONMENT || 'S2';
  let scheduled = false, retrySecurityBlocked = false;
  let markets = ['mx','pe','co','cl'];
  for (const arg of argv) {
    if (arg === '--no-publish') publish = false;
    else if (arg === '--publish') publish = true;
    else if (arg === '--scheduled') scheduled = true;
    else if (arg === '--retry-security-blocked') retrySecurityBlocked = true;
    else if (arg.startsWith('--markets=')) markets = [...new Set(arg.slice('--markets='.length).split(',').map(m => m.trim().toLowerCase()))];
    else if (arg.startsWith('--environment=')) environment = arg.slice('--environment='.length);
    else throw new Error('Unsupported keep-alive argument.');
  }
  environment = String(environment).trim().toUpperCase();
  if (!['S1','S2'].includes(environment)) throw new Error('Keep-alive requires S1 or S2.');
  if (!markets.length || markets.some(m => !['mx','pe','co','cl'].includes(m))) throw new Error('Invalid keep-alive market scope.');
  if(scheduled&&retrySecurityBlocked)throw new Error('Reviewed security recovery cannot be scheduled.');
  return { publish, environment, scheduled, markets, ...(retrySecurityBlocked?{retrySecurityBlocked:true}:{}) };
}
async function main({ argv = process.argv.slice(2), env = process.env, cycle = runKeepAliveCycle, activity = jenkinsBuildsIdle, configure = publisherEnvironment, log = console.log, save = true, reporter = beginCycle, now = Date.now, resumeReplay = true, saveSummary = (output,summary) => { fs.mkdirSync(path.dirname(output), { recursive:true }); writeJsonAtomically(output, summary); } } = {}) {
  const args = parseArgs(argv, env);
  const runtimeEnv = configure(env);
  let observation, reportingWarning = false;
  const bestEffort = action => { try { return action(); } catch { if (!reportingWarning) log('[auth:keepalive] Observability unavailable; auth outcome is preserved.'); reportingWarning = true; } };
  if (save) observation = bestEffort(() => reporter(args, { directory: require('../utils/authOperationsStore.cjs').dataDirectory(runtimeEnv) }));
  let activityResult;
  try { activityResult = await activity(runtimeEnv, { markets: args.markets }); }
  catch (error) { bestEffort(() => observation?.finish(null, 'FAILED')); throw error; }
  bestEffort(() => observation?.event({kind:'activity',...activityResult}));
  const available = availableAuthMarkets(args.markets, activityResult);
  if (!available.length) {
    log('[auth:keepalive] BUSY: no independently available market confirmed.');
    bestEffort(() => observation?.finish(null,'BUSY'));
    return 3;
  }
  const cycleStartedAt = now();
  const completed = new Map();
  let humanWait = false;
  const onEvent = event => {
    if (event.status === 'HUMAN_REQUIRED') humanWait = true;
    if (event.kind === 'bundle' && event.status === 'READY') completed.set(event.market, now());
    bestEffort(()=>observation?.event(event));
  };
  const options = { environment: args.environment, publish: args.publish, env: runtimeEnv, onEvent };
  const cleanup = {reapVerifiers:require('../utils/authVerifierRegistry.cjs').reapOrphanedVerifiers};
  let summary;
  try { summary = await cycle({ ...options, markets: available, retrySecurityBlocked:args.retrySecurityBlocked===true },cleanup); }
  catch (error) { bestEffort(() => observation?.finish(null,'FAILED')); throw error; }
  for (const market of args.markets.filter(m => !available.includes(m))) {
    const rows = MARKET_SLOTS[market].map(slot => ({market, slot, environment:args.environment, status:'BUSY', attempts:0}));
    summary.identities.push(...rows);
    summary.busy.push(...rows);
    summary.finalized.push({market,status:'BUSY',published:false});
    summary.ok = false;
    log('[auth:keepalive] '+market.toUpperCase()+' BUSY: running or queued Jenkins job. No session change.');
  }
  const scheduledS2 = args.scheduled && args.environment === 'S2';
  // An interactive wait within the task's 75-minute budget is not a host pause.
  const interrupted = now() - cycleStartedAt > (scheduledS2 && humanWait ? 75 : 20) * 60000;
  if (scheduledS2 && !interrupted && !summary.processCleanup?.unproven) {
    try {
      const busy = new Set((summary.busy || []).map(row => row.market));
      const due = await missedMarkets({ ...options, markets:args.markets, started:cycleStartedAt, now, completed, busy, activity });
      if (due.length) {
        log('[auth:keepalive] Missed interval, verify only: ' + due.join(','));
        const extra = await cycle({ ...options, markets:due, verifyOnly:true },cleanup);
        for (const key of ['identities','finalized','blocking','busy']) {
          summary[key] = replaceMarkets(summary[key],extra[key],due);
        }
        summary.processCleanup = extra.processCleanup;
        summary.ok = extra.ok && !summary.busy.length && !summary.blocking.length &&
          summary.finalized.every(row=>row.status==='READY');
      }
    } catch (error) { bestEffort(()=>observation?.finish(null,'FAILED')); throw error; }
  }
  log('[auth:keepalive] Owned verifier cleanup: '+JSON.stringify(summary.processCleanup||{}));
  if (save) {
    const output = path.resolve('test-results/auth-keepalive', `last-cycle-${args.environment.toLowerCase()}${args.markets.length === 4 ? '' : '-' + [...args.markets].sort().join('-')}.json`);
    bestEffort(() => saveSummary(output, { generatedAt: new Date().toISOString(), ...summary }));
  }
  bestEffort(() => observation?.finish(summary));
  // A paused host can resume after every child deadline and invalidate the
  // pre-pause proof. Release the old cycle first, then run verify-first once.
  if (resumeReplay && !args.retrySecurityBlocked && interrupted) {
    log('[auth:keepalive] Prolonged cycle interruption; immediate bounded verify-first recovery.');
    return main({argv,env,cycle,activity,configure,log,save,reporter,saveSummary,now,resumeReplay:false});
  }
  if (summary.ok) return 0;
  if (summary.blocking?.some(r => r.status === 'HUMAN_REQUIRED')) return 2;
  const failure = summary.processCleanup?.unproven || summary.finalized?.some(r => !['READY','BUSY'].includes(r.status));
  return summary.busy?.length && !summary.blocking?.length && !failure ? 3 : 1;
}
if (require.main === module) main().then(code => { process.exitCode = code; }).catch(() => { console.error('[auth:keepalive] FAILED: no READY was emitted; inspect the safe phase/status summary.'); process.exitCode = 1; });
module.exports = { parseArgs, main };
