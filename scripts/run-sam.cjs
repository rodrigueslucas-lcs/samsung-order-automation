const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { plan } = require('../utils/samRunner.cjs');
const { acquireMarketLease, leaseDirectory } = require('../utils/authMarketLease.cjs');
const { executeRun } = require('./run-epp-qst.cjs');

function acquireForSam(run, {
  acquire = acquireMarketLease, now = () => performance.now(),
  sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms),
  log = console.log, waitMs = 180000,
} = {}) {
  const guestAddi = run.id === 'SAM-24914' && run.environment === 'S2' && run.market === 'CO' &&
    run.store === 'BASE_STORE' && run.suite === 'QST' && run.cases?.length === 1 &&
    run.cases[0].id === run.id && run.env.LOCAL_SAM_ORDER_RUN && !run.env.CI &&
    !run.env.JENKINS_URL && !run.env.BUILD_TAG && !run.env.AUTH_MARKET_LEASE;
  const guestPickup = run.id === 'SAM-24998' && run.environment === 'S2' && run.market === 'MX' &&
    run.store === 'BASE_STORE' && run.suite === 'DST' && run.cases?.length === 1 &&
    run.cases[0].id === run.id && run.cases[0].kind === 'store-pickup' && !run.list &&
    run.env.DST_DIRECT_ORDER_ID === run.id && run.env.ALLOW_ORDER_SUBMIT === '1' &&
    run.env.ALLOW_PAYMENT_SUBMIT === '1' && !run.env.CI && !run.env.JENKINS_URL &&
    !run.env.BUILD_TAG && !run.env.AUTH_MARKET_LEASE;
  if (guestAddi || guestPickup) {
    const marketKey = run.market.toLowerCase();
    const suffix = guestAddi ? '-GuestAddi' : '-GuestPickup';
    // Always serialize direct guest attempts for the same case, even across a keep-alive
    // handoff. Keep the same parent directory for shared order holds.
    const dir = path.resolve(leaseDirectory(run.env), '..', path.basename(leaseDirectory(run.env)) + suffix);
    const guest = acquire(marketKey, 'S2', { directory: dir });
    let market;
    try {
      market = acquire(marketKey, 'S2');
    } catch (error) {
      if (error.code !== 'AUTH_BUSY' || !error.keepAlive) {
        guest();
        throw error;
      }
      log('[sam] ' + (guestAddi ? 'CO S2 Addi' : 'MX S2 pickup') + ' is using an isolated guest cart while keep-alive verifies registered sessions.');
    }
    const release = () => { try { market?.(); } finally { guest(); } };
    release.env = guest.env;
    return release;
  }
  const deadline = now() + waitMs;
  let waiting = false;
  for (;;) {
    try { return acquire(run.market.toLowerCase(), run.environment); }
    catch (error) {
      if (error.code !== 'AUTH_BUSY' || !error.keepAlive || run.env.CI || run.env.JENKINS_URL) throw error;
      const remaining = deadline - now();
      if (remaining <= 0) throw error;
      if (!waiting) log('[sam]', run.market, 'waiting for keep-alive to release the session (up to 3 min). Test has not started.');
      waiting = true;
      sleep(Math.min(5000, remaining));
      if (now() >= deadline) throw error;
    }
  }
}

function runPlaywright(run) {
  const { market, environment, store, suite, command, output, list } = run;
  console.log('[sam]', suite, market, store, environment, run.cases.map(c => c.id).join(', '), list ? 'DISCOVERY' : output);
  if (suite === 'QST' && store === 'EPP') {
    if (!list) fs.mkdirSync(output, { recursive: true });
    return executeRun(run);
  }
  const release = list ? null : acquireForSam(run);
  try {
    if (!list) fs.mkdirSync(output, { recursive: true });
    if (run.env.LOCAL_SAM_ORDER_RUN) console.log('[sam] S2 new order authorized, not yet submitted', run.id);
    const env = { ...run.env, ...release?.env };
    if (release) env.NODE_OPTIONS = [env.NODE_OPTIONS, '--require=' + JSON.stringify(path.resolve('utils/authLeasePreload.cjs').replaceAll('\\', '/'))].filter(Boolean).join(' ');
    return spawnSync(process.execPath, command, { env, stdio: 'inherit', windowsHide: true }).status ?? 1;
  } finally { release?.(); }
}

function verifyResults(run, report) {
  const found = new Map();
  function collect(suite) {
    for (const spec of suite.specs || []) {
      const id = spec.title.match(/\bSAM-\d+\b/)?.[0];
      if (!id || found.has(id) || spec.tests.length !== 1) throw Error('SAM_RESULT_SCOPE_MISMATCH');
      found.set(id, spec.tests[0].results.at(-1)?.status);
    }
    for (const child of suite.suites || []) collect(child);
  }
  collect(report);
  if (found.size !== run.cases.length || run.cases.some(({id}) => !found.has(id))) throw Error('SAM_RESULT_SCOPE_MISMATCH');
  const incomplete = [...found].filter(([, status]) => status !== 'passed');
  if (incomplete.length) {
    console.error('[sam] No functional PASS for', incomplete.map(([id]) => id).join(', '), 'See results.json for the cause.');
    return 1;
  }
  return 0;
}

function writeLocalResult(run, exitCode) {
  if (run.list || !run.id || !run.output) return;
  const file = path.join(run.output, 'results.json');
  if (!fs.existsSync(file)) return;
  // Preserve how the operator launched this test. Playwright's JSON alone
  // does not distinguish a local visible window from a headless session.
  const metadata = {
    samId: run.id, market: run.market, environment: run.environment, store: run.store, suite: run.suite,
    requestedMode: run.debug ? 'debug' : run.headed ? 'headed' : 'headless',
    newOrder: Boolean(run.env.LOCAL_SAM_ORDER_RUN), manualPayment: Boolean(run.env.SAM_MANUAL_PAYMENT),
    inspectionPause: Boolean(run.env.SAM_PAUSE_BEFORE_PAYMENT),
    exitCode, report: 'results.json', finishedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(run.output, 'sam-run.json'), JSON.stringify(metadata, null, 2) + '\n', {flag:'wx'});
}

function execute(run) {
  const status = runPlaywright(run);
  if (status === 1 && !run.list && run.id === 'SAM-24914' && run.market === 'CO' &&
      run.store === 'BASE_STORE' && run.environment === 'S2' && run.env.LOCAL_SAM_ORDER_RUN) {
    // Explain the verified defect locally. Never convert a rejected order to a PASS.
    const file = path.join(run.output, 'results.json');
    if (fs.existsSync(file)) {
      const report = JSON.parse(fs.readFileSync(file, 'utf8'));
      const defect = require('../governance/known-defects.json').defects.find(d =>
        d.jira === 'RT-806107' && d.status === 'OPEN');
      const { isAddiRejection } = require('./co-qst-exit-policy.cjs');
      const specs = suite => [...(suite.specs || []), ...(suite.suites || []).flatMap(specs)];
      const cases = specs(report);
      const results = cases[0]?.tests?.[0]?.results;
      if (!report.errors?.length && cases.length === 1 && cases[0].title.startsWith(run.id + ' ') &&
          cases[0].tests.length === 1 && results?.length === 1 && isAddiRejection(results[0], defect)) {
        console.error('[sam] KNOWN DEFECT', defect.url, 'Addi 601. No confirmed order.');
      }
    }
  }
  if (run.list) return status;
  // A skipped Playwright run can exit 0. Require a complete, unique selection.
  const exitCode = status || verifyResults(run, JSON.parse(fs.readFileSync(path.join(run.output, 'results.json'), 'utf8')));
  writeLocalResult(run, exitCode);
  return exitCode;
}

if (require.main === module) {
  try { process.exitCode = execute(plan(process.argv.slice(2))); }
  catch (error) {
    const safe = /^(New order requires|Expected |Unknown or repeated|Suite commands|Conflicting browser|Staging only|No executable official|Ambiguous official|No pre-payment|The Addi|SAM_RESULT_SCOPE_MISMATCH|DST_PROFILE_WRITE_SELECTION_MUST_BE_EXPLICIT)/;
    console.error(error.code === 'AUTH_BUSY' ? '[sam] BUSY: another operation owns the lane.'
      : '[sam] ' + (safe.test(error.message) ? error.message : 'Check official scope, staging settings and runtime files. Sensitive details suppressed.'));
    process.exitCode = error.code === 'AUTH_BUSY' ? 73 : 2;
  }
}
module.exports = { execute, verifyResults, acquireForSam, writeLocalResult };
