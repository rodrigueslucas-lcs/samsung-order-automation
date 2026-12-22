const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { plan } = require('../utils/samRunner.cjs');
const { acquireMarketLease, leaseDirectory } = require('../utils/authMarketLease.cjs');
const { executeRun } = require('./run-epp-qst.cjs');

function acquireForSam(run, {
  acquireEpp = require('../utils/eppSession.cjs').acquireEppLease,
  acquire = acquireMarketLease, now = () => performance.now(),
  sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms),
  log = console.log, waitMs = 180000,
} = {}) {
  const localGuest = run.environment === 'S2' && run.store === 'BASE_STORE' && !run.list &&
    run.cases?.length === 1 && run.cases[0].id === run.id && !run.env.CI &&
    !run.env.JENKINS_URL && !run.env.BUILD_TAG && !run.env.AUTH_MARKET_LEASE;
  const guestAddi = localGuest && run.id === 'SAM-24914' && run.market === 'CO' &&
    run.suite === 'QST' && run.env.LOCAL_SAM_ORDER_RUN;
  // These order-process tests use a fresh anonymous cart and an independent
  // BO context. Keep the same market-wide guest lock across all three flows.
  const guestOrder = localGuest && run.suite === 'DST' &&
    ((run.market === 'MX' && run.id === 'SAM-24998' && run.cases[0].kind === 'store-pickup') ||
     (run.market === 'MX' && run.id === 'SAM-25003' && run.cases[0].kind === 'debit-card') ||
     (run.id === { MX: 'SAM-25012', CO: 'SAM-24921' }[run.market] && run.cases[0].kind === 'order-process' &&
      run.env.DST_PRIORITY === 'P2' && run.env.ALLOW_PROFILE_WRITE === '0' && run.env.ALLOW_CRONJOB_RUN === '0' &&
      run.env.ALLOW_REWARDS_REDEEM === '0')) &&
    run.env.DST_DIRECT_ORDER_ID === run.id && run.env.ALLOW_ORDER_SUBMIT === '1' &&
    run.env.ALLOW_PAYMENT_SUBMIT === '1';
  // CL/CO/PE use a fresh API context for public setup/feed GETs. MX opens
  // an empty browser context and proves anonymous identity before the GET.
  // Never share the maintenance lane for an operator-supplied endpoint.
  const publicFeed = localGuest && run.suite === 'DST' && run.env.DST_PRIORITY === 'P2' &&
    run.env.DST_ENVIRONMENT === 'S2' && run.env.TEST_MARKET === run.market &&
    run.cases[0].kind === 'shopping-feed' &&
    { CL: 'SAM-24783', CO: 'SAM-24872', MX: 'SAM-24961', PE: 'SAM-25054' }[run.market] === run.id &&
    run.cases[0].spec === 'tests/markets/' + run.market.toLowerCase() + '/dst/base-store/shopping-feed.spec.js' &&
    !run.env['DST_' + run.market + '_GOOGLE_FEED_URL'] && !run.env.JENKINS_HOME && !run.env.EPP_LEASE_TOKEN;
  // Public reads use the same exclusive guest lease as anonymous cart checks.
  const guestCheck = localGuest && run.env.ALLOW_CRONJOB_RUN === '0' &&
    run.env.ALLOW_ORDER_SUBMIT === '0' &&
    run.env.ALLOW_PAYMENT_SUBMIT === '0' && run.env.ALLOW_PROFILE_WRITE === '0' &&
    run.env.ALLOW_REWARDS_REDEEM === '0' && !run.env.LOCAL_SAM_ORDER_RUN && (
      publicFeed ||
      (run.suite === 'QST' && run.market === 'MX' && run.id === 'SAM-25016' &&
        run.env.MX_QST_STICKY_IDENTITY === 'guest') ||
      (run.suite === 'QST' && run.market === 'CO' && run.id === 'SAM-24925' &&
        run.env.CO_QST_STICKY_IDENTITY === 'guest') ||
      (run.suite === 'DST' && run.cases[0].kind === 'mobile-ui' &&
        { CL: 'SAM-24834', CO: 'SAM-24924', MX: 'SAM-25015', PE: 'SAM-25107' }[run.market] === run.id) ||
      (run.suite === 'DST' && run.market === 'CL' && run.id === 'SAM-24835' &&
        run.cases[0].kind === 'sticky') ||
      (run.suite === 'DST' && run.market === 'PE' && run.id === 'SAM-25108' &&
        run.cases[0].kind === 'quick-win' && run.env.DST_PE_STICKY_IDENTITY === 'guest') ||
      (run.suite === 'DST' && run.market === 'MX' &&
        ((run.id === 'SAM-24973' && run.cases[0].kind === 'quick-win' &&
          run.env.DST_MX_SUMMARY_IDENTITY === 'guest' && !run.env.DST_DIRECT_MX_SUMMARY_ID) ||
         (run.id === 'SAM-24978' && run.cases[0].kind === 'promotion'))) ||
      (run.suite === 'DST' && ['cart-promotion', 'cart-addons'].includes(run.cases[0].kind) &&
        run.cases[0].guestCart === true)
    );
  if (guestAddi || guestOrder || guestCheck) {
    const marketKey = run.market.toLowerCase();
    // Keep the original MX pickup directory so debit and pickup serialize across runner versions.
    const suffix = guestCheck ? '-GuestCheck' : guestAddi ? '-GuestAddi' : '-GuestPickup';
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
      log('[sam] ' + run.market + ' S2 ' + run.id + (publicFeed ? ' is reading the public feed' : ' is using an isolated guest cart') +
        ' while keep-alive verifies registered sessions.');
    }
    const release = () => { try { market?.(); } finally { guest(); } };
    release.env = guest.env;
    return release;
  }
  const deadline = now() + waitMs;
  let waiting = false;
  for (;;) {
    try {
      let market;
      try { market = acquire(run.market.toLowerCase(), run.environment); }
      catch (error) {
        // These direct pymesmx checks use only the programme cart. A Base
        // Store keep-alive cannot own it. Still require the full EPP lease.
        const allowed = { 'SAM-25036':'address-roundtrip', 'SAM-25043':'address-roundtrip',
          'SAM-25023':'quantity', 'SAM-25042':'invalid-address', 'SAM-25029':'cart-care', 'SAM-25026':'cart-addons',
          'SAM-25025':'cart-promotion', 'SAM-25027':'trade-up', 'SAM-25028':'trade-in' };
        if (error.code !== 'AUTH_BUSY' || !error.keepAlive || run.list ||
            run.suite !== 'DST' || run.store !== 'EPP' || run.market !== 'MX' || run.environment !== 'S2' ||
            run.env.CI || run.env.JENKINS_URL || run.env.BUILD_TAG || run.env.AUTH_MARKET_LEASE ||
            run.env.LOCAL_SAM_ORDER_RUN || run.env.EPP_LEASE_TOKEN ||
            !Object.hasOwn(allowed, run.id) || run.cases.length !== 1 || run.cases[0].id !== run.id ||
            allowed[run.id] !== run.cases[0].kind ||
            ['ALLOW_PAYMENT_SUBMIT','ALLOW_ORDER_SUBMIT','ALLOW_PROFILE_WRITE','ALLOW_REWARDS_REDEEM','ALLOW_CRONJOB_RUN']
              .some(key => run.env[key] !== '0')) throw error;
        const config = require('../config/markets/epp').getEppConfig('MX', run.env);
        if (config.program !== 'pymesmx' || config.environment !== 'S2' || config.authSlot !== 'primary') throw error;
        const programme = acquireEpp(config, run.env);
        const release = () => programme.release();
        release.env = programme.env;
        return release;
      }
      if ((run.suite !== 'DST' && !run.env.QST_DIRECT_EPP_LOGIN_ID) || run.store !== 'EPP' || run.environment !== 'S2' ||
          run.list || run.env.CI || run.env.JENKINS_URL) return market;
      // Reserve the programme before Playwright starts. Release the market
      // before waiting so maintenance can complete without a circular wait.
      let programme;
      try {
        const config = require('../config/markets/epp').getEppConfig(run.market, run.env);
        if (config.environment !== run.environment) throw Error('EPP environment mismatch');
        programme = acquireEpp(config, run.env);
      } catch (error) { market(); throw error; }
      const release = () => { try { programme.release(); } finally { market(); } };
      release.env = { ...market.env, EPP_LEASE_TOKEN: programme.env.EPP_LEASE_TOKEN };
      return release;
    }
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
  // Restored EPP campaigns retain their own lease + optional bundle preflight.
  // The fresh, operator-assisted sign-in instead owns both leases, like DST.
  if (suite === 'QST' && store === 'EPP' && !run.env.QST_DIRECT_EPP_LOGIN_ID) {
    if (!list) fs.mkdirSync(output, { recursive: true });
    return executeRun(run);
  }
  const release = list ? null : acquireForSam(run);
  try {
    if (!list) fs.mkdirSync(output, { recursive: true });
    if (run.env.PE_REWARDS_RESUME_RUN) console.log('[sam] S2 verifying existing Rewards redemption before card payment', run.id);
    else if (run.env.LOCAL_SAM_ORDER_RUN) console.log('[sam] S2 new order authorized, not yet submitted', run.id);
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
    newOrder: Boolean(run.env.LOCAL_SAM_ORDER_RUN && !run.env.PE_REWARDS_RESUME_RUN), manualPayment: Boolean(run.env.SAM_MANUAL_PAYMENT),
    ...(run.env.PE_REWARDS_RESUME_RUN ? { resumedRedemptionFrom: run.env.PE_REWARDS_RESUME_RUN } : {}),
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
