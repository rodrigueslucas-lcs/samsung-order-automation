// Used both as a CLI and as its isolated Playwright configuration.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { scope } = require('../utils/dstReceiptSource.cjs');

if (require.main === module) {
  const [id, run, ...extra] = process.argv.slice(2);
  if (extra.length || !id || !run) throw Error('Expected one SAM and one original DST run ID');
  scope(id, run);
  const result = spawnSync(process.execPath, [require.resolve('@playwright/test/cli'), 'test', '--config', __filename], {
    cwd:path.resolve(__dirname, '..'), stdio:'inherit', windowsHide:true,
    env:{...process.env, RECEIPT_ID:id, RECEIPT_RUN:run, ALLOW_ORDER_SUBMIT:'0', ALLOW_PAYMENT_SUBMIT:'0',
      ALLOW_PROFILE_WRITE:'0', PWDEBUG:'', DEBUG:'', ENABLE_ALLURE:'0'},
  });
  process.exitCode = result.status ?? 1;
}

// The Playwright worker also loads this config when invoked directly.
// Trace and screenshot settings alone do not suppress the mailbox ARIA snapshot.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';

module.exports = {
  testDir:__dirname, testMatch:'receipt-reconciliation.pw.js', workers:1, retries:0, timeout:360000,
  outputDir:path.resolve(__dirname, '../test-results/dst-receipts', Date.now() + '-' + process.pid),
  reporter:'list', use:{channel:'chrome', headless:true, serviceWorkers:'block',
    trace:'off', screenshot:'off', video:'off', storageState:{cookies:[], origins:[]}},
};
