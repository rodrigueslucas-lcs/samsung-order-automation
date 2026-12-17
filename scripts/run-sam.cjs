const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { plan } = require('../utils/samRunner.cjs');
const { acquireMarketLease } = require('../utils/authMarketLease.cjs');
const { executeRun } = require('./run-epp-qst.cjs');

function runPlaywright(run) {
  const { market, environment, store, suite, command, output, list } = run;
  console.log('[sam]', suite, market, store, environment, run.cases.map(c => c.id).join(', '), list ? 'DISCOVERY' : output);
  if (run.env.LOCAL_SAM_ORDER_RUN) console.log('[sam] S2 NEW ORDER', run.id, run.env.LOCAL_SAM_ORDER_RUN);
  if (!list) fs.mkdirSync(output, { recursive: true });
  if (suite === 'QST' && store === 'EPP') return executeRun(run);
  const release = list ? null : acquireMarketLease(market.toLowerCase(), environment);
  try {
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

function execute(run) {
  const status = runPlaywright(run);
  if (run.list || status !== 0) return status;
  // A skipped Playwright run can exit 0. Require a complete, unique selection.
  return verifyResults(run, JSON.parse(fs.readFileSync(path.join(run.output, 'results.json'), 'utf8')));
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
module.exports = { execute, verifyResults };
