const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

function acquireRefreshLock(market, environment, slot, directory = path.resolve('playwright/.auth'), {bootStartedAt=Date.now()-require('node:os').uptime()*1000}={}) {
  if (!['mx', 'pe', 'co', 'cl'].includes(market) || !['S1', 'S2'].includes(environment) || !['primary', 'second'].includes(slot)) throw new Error('Invalid refresh lock identity.');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `.refresh-${market}-${environment.toLowerCase()}-${slot}.lock`);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const descriptor = fs.openSync(file, 'wx', 0o600);
      const owner = JSON.stringify({ pid: process.pid, started: Date.now() });
      fs.writeFileSync(descriptor, owner);
      fs.closeSync(descriptor);
      return () => { if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === owner) fs.rmSync(file, { force: true }); };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let owner;
      try { owner = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
      let alive = !(Number.isFinite(owner?.started)&&owner.started<bootStartedAt-5000);
      if (alive && Number.isInteger(owner?.pid) && owner.pid > 0) {
        alive = require('./authMarketLease.cjs').processAlive(owner.pid);
      }
      if (alive || attempt) throw new Error(`${market.toUpperCase()} ${environment} ${slot} refresh is already active. Keep the existing command/window; a second refresh cannot share this profile.`);
      const reaperDirectory=path.join(directory,'.refresh-reapers');
      const releaseReaper=require('./authMarketLease.cjs').acquireMarketLease(market,environment,{directory:reaperDirectory,env:{}});
      try{const latest=JSON.parse(fs.readFileSync(file,'utf8'));if(latest.pid!==owner.pid||latest.started!==owner.started)throw Object.assign(new Error('Refresh lock owner changed.'),{code:'AUTH_BUSY'});fs.rmSync(file,{force:true});}
      finally{releaseReaper();try{fs.rmdirSync(reaperDirectory);}catch(error){if(!['ENOENT','ENOTEMPTY','EEXIST'].includes(error.code))throw error;}}
    }
  }
}

// A manual refresh can finish the exact browser retained by keep-alive.
// Reconcile under the market lease after fresh verification and proven close.
function reconcileVerifiedClose({ market, environment, slot }, fingerprint, store = require('./authKeepAliveRunner.cjs')) {
  if (!/^[a-f0-9]{64}$/.test(fingerprint || '')) return false;
  const state = store.readCheckpoint(market, environment);
  if (state.securityBlocks?.[slot] || state.pendingClose?.[slot] !== fingerprint) return false;
  for (const key of ['pendingClose', 'human', 'handoff']) {
    if (state[key]) delete state[key][slot];
  }
  store.saveCheckpoint(market, environment, state);
  return true;
}

function runAuthChild(script, env, { label, log, timeoutMs, heartbeatMs = 15000, interactive = false }) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const args = env.AUTH_MARKET_LEASE ? ['scripts/auth-leased-child.cjs', script] : [script];
    const child = spawn(process.execPath, args, { env, stdio: 'inherit', windowsHide: true });
    const heartbeat = setInterval(() => log(`${label} active (${Math.round((Date.now() - started) / 1000)}s). ${interactive ? 'Keep its Chrome open; complete any requested login/CAPTCHA/MFA there.' : 'Waiting for this phase; no interactive login is started here.'}`), heartbeatMs);
    let timedOut = false;
    let cancelled;
    const deadline = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, timeoutMs);
    const stop = signal => child.kill(signal);
    const interrupted = () => { cancelled = 'SIGINT'; stop('SIGINT'); };
    const terminated = () => { cancelled = 'SIGTERM'; stop('SIGTERM'); };
    process.once('SIGINT', interrupted);
    process.once('SIGTERM', terminated);
    const cleanup = () => {
      clearInterval(heartbeat); clearTimeout(deadline);
      process.removeListener('SIGINT', interrupted); process.removeListener('SIGTERM', terminated);
    };
    child.once('error', () => { cleanup(); reject(new Error(`${label} could not start its Node process.`)); });
    child.once('close', (code, signal) => {
      cleanup();
      if (timedOut) reject(new Error(`${label} exceeded its bounded wait. Owned ended-attempt cleanup follows; live human gates remain preserved. No further login was submitted.`));
      else if (cancelled || signal) reject(new Error(`${label} interrupted (${cancelled || signal}); no automatic login restart.`));
      else resolve(code ?? 1);
    });
  });
}

async function refreshAuth({ market, environment, slot = 'primary', env, publishScript }, {
  runChild = runAuthChild, acquire = acquireRefreshLock, log = console.log,
  captureBrowser = require('./authBrowserLifecycle.cjs').captureAuthBrowser,
  acquireMarket = require('./authMarketLease.cjs').acquireMarketLease,
  browserClosed = require('./authBrowserLifecycle.cjs').authBrowserClosed,
  checkpoints = require('./authKeepAliveRunner.cjs'),
  securityGate = require('./authBrowserLifecycle.cjs').authBrowserSecurityGate,
  recordSecurity = require('./authBrowserLifecycle.cjs').recordAuthSecurityBlock,
} = {}) {
  if (!['mx', 'pe', 'co', 'cl'].includes(market) || !['S1', 'S2'].includes(environment) || !['primary', 'second'].includes(slot)) {
    throw new Error('Refresh requires a supported market, S1/S2 environment and primary/second slot.');
  }
  const prefix = `[auth:refresh:${market}]`;
  const report = text => log(`${prefix} ${text}`);
  const regional = !env.AUTH_MARKET_LEASE && env.AUTH_REFRESH_ALL === '1';
  const releaseMarket = acquireMarket(market, environment, { env, ...(regional ? {purpose:'refresh'} : {}) });
  // Only the top-level regional refresh reports. Its children already belong
  // to the same lease, and a keep-alive recovery has its own cycle.
  let observer;
  const observe = action => { try { action(); } catch { /* a report cannot decide the login outcome */ } };
  if (regional) observe(() => {
    const store = require('./authOperationsStore.cjs');
    observer = store.beginCycle({markets:[market], environment, origin:'MANUAL_REFRESH'}, {directory:store.dataDirectory(env)});
    observer.event({market,slot,status:'REFRESHING'});
  });
  let release;
  let ownedBrowser;
  let priorFingerprint;
  let loginStarted = false, completed = false, humanRequired = false, verifiedClosed = false;
  let securityBlocked = false;
  const identity = {market, environment, slot};
  const denial = () => Object.assign(new Error('SAMSUNG_ACCOUNT_SECURITY_BLOCKED: provider denied access. No login restart.'), {code:'AUTH_SECURITY_BLOCKED'});
  try {
    env = { ...env, ...releaseMarket.env };
    release = acquire(market, environment, slot);
    if (await securityGate(identity)) {
      securityBlocked = true;
      ownedBrowser = await captureBrowser(identity);
      await ownedBrowser?.closeSecurityBlocked?.(() => recordSecurity(identity));
      throw denial();
    }
    // A manual login may start in a new window after the original human
    // handoff ended. Snapshot only this slot while both locks are held.
    const before = checkpoints.readCheckpoint(market, environment);
    if (before.human?.[slot] && before.pendingClose?.[slot] && await browserClosed(identity) === true) {
      priorFingerprint = before.pendingClose[slot];
    }
    const interactiveMs = Number(env[`${market.toUpperCase()}_AUTH_INTERACTIVE_TIMEOUT_MS`] || 600000);
    if (!Number.isFinite(interactiveMs) || interactiveMs < 1000) throw new Error('Auth interactive timeout must be at least 1000ms.');
    const manual = env[`${market.toUpperCase()}_AUTH_MANUAL`] === '1';
    const stages = [
      ['login', `scripts/auth-login-${market}.cjs`, interactiveMs + 180000],
      ['verify', `scripts/auth-verify-${market}.cjs`, 240000],
      ['package', `scripts/auth-package-${market}.cjs`, 60000],
    ];
    if (env.JENKINS_AUTH_PUBLISH === '1' && publishScript) stages.push(['publish', publishScript, 120000]);
    for (const [phase, script, timeoutMs] of stages) {
      const label = `${market.toUpperCase()} ${environment} ${slot} · ${phase}`;
      report(label);
      const phaseEnv = phase === 'verify' ? { ...env, [`${market.toUpperCase()}_AUTH_AUTO_RENEW`]: '0' } : env;
      if (phase === 'login') loginStarted = true;
      let status = await runChild(script, phaseEnv, { label, log: report, timeoutMs, interactive: phase === 'login' });
      // One restart for a lost page or a positively closed authorization that
      // ended at the human gate before any password. A live human gate,
      // security denial and unclassified provider failure never restart.
      if (phase === 'login' && [75,76].includes(status) && !manual) {
        if (status === 76) {
          priorFingerprint = checkpoints.readCheckpoint(market, environment).pendingClose?.[slot];
        }
        report(status === 76 ? 'Human-gate authorization ended and its window closed; requesting fresh authorization once.' : 'Browser/page was lost; reconnecting once to the same dedicated profile.');
        status = await runChild(script, env, { label, log: report, timeoutMs, interactive: true });
      }
      if (status !== 0) {
        if (phase === 'login' && status === 78) {
          // Exit 78 also covers unrelated prerequisites. Only the verified
          // provider denial page may turn this attempt into a security hold.
          ownedBrowser = await captureBrowser(identity);
          await ownedBrowser?.closeSecurityBlocked?.(async () => {
            securityBlocked = true;
            await recordSecurity(identity);
          });
          if (securityBlocked) throw denial();
        }
        if (status === 79) {
          humanRequired = true;
          const error = new Error(`${label}: Samsung Account requires human CAPTCHA/MFA. No credentials were retried and no READY was emitted.`);
          error.code = 'AUTH_HUMAN_REQUIRED'; throw error;
        }
        if (status === 73) throw new Error(`${label}: auth profile is busy or its connection could not be verified. Check the active operation before retrying.`);
        if (status === 78) throw new Error(`${label}: prerequisite failed; inspect the configuration/SSO or verification message above.`);
        throw new Error(`${label} failed (exit ${status}). No blind login retry; inspect the visible browser and the specific message above.`);
      }
      report(`${phase} complete`);
      if (phase === 'verify' && ownedBrowser) {
        const closed = await ownedBrowser.closeVerified();
        verifiedClosed = true;
        if (closed === true) {
          const identity = { market, environment, slot };
          const matched = reconcileVerifiedClose(identity, ownedBrowser.fingerprint, checkpoints);
          // Exit 76 may mean only the rejected tab closed. A replacement
          // browser's close alone cannot prove that the old profile exited.
          if (!matched && priorFingerprint && await browserClosed(identity) === true) {
            reconcileVerifiedClose(identity, priorFingerprint, checkpoints);
          }
        }
        report('Verified dedicated Chrome closed; packaging/publication are independent.');
      }
      if (phase === 'login' && !(market === 'co' && env.CO_STOREFRONT_URL && new URL(env.CO_STOREFRONT_URL).hostname === 'p6-pre-qa2.samsung.com')) {
        ownedBrowser = await captureBrowser({ market, environment, slot });
      }
    }
    if (ownedBrowser && !verifiedClosed) {
      await ownedBrowser.closeVerified();
      report('Verified dedicated Chrome closed.');
    }
    report(`READY · ${market.toUpperCase()} ${environment} ${slot} authenticated session refreshed, verified and packaged.`);
    report('CAPTCHA/MFA remains a human security gate when Samsung Account requests it.');
    completed = true;
  } finally {
    try {
      if (loginStarted && !completed && !humanRequired && !verifiedClosed) {
        try {
          ownedBrowser ||= await captureBrowser({ market, environment, slot });
          if (await ownedBrowser?.closeEnded?.({attemptState:'ENDED',humanRequired:false})) report('Ended refresh: owned auth-only Chrome closed.');
          else if (await ownedBrowser?.closeIdle?.()) report('Ended refresh: idle dedicated Chrome closed.');
        } catch { report('Idle browser cleanup unproven; no unrelated window was closed.'); }
      }
    } finally {
      try {
        try { await ownedBrowser?.dispose(); }
        finally { try { release?.(); } finally { releaseMarket(); } }
      } catch (error) { completed=false; throw error; }
      finally {
        const published = completed && env.JENKINS_AUTH_PUBLISH==='1' && !!publishScript;
        observe(() => observer?.finish({
          identities:[{market,slot,status:completed?'RECOVERED':humanRequired||securityBlocked?'HUMAN_REQUIRED':'FAILED',
            ...(securityBlocked ? {reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED'} : {})}],
          finalized:[{market,status:completed?'READY':'SKIPPED',published,synchronized:published}],
        }));
      }
    }
  }
}

module.exports = { refreshAuth, runAuthChild, acquireRefreshLock, reconcileVerifiedClose };
