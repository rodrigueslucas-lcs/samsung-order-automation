import { test } from '@playwright/test';
import BackOfficeSearchPage from '../../pages/BackOfficeSearchPage';
import credentials from '../../utils/backofficeAdminCredentials';
import config from '../../config/markets/epp';
import attempts from '../../utils/eppOrderAttempt.cjs';
import policy from '../../utils/dstEppOrderProcess.cjs';
import desktop from '../../utils/desktopViewport.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function verifyEppOrderProcess(browser, page, info, market, id, placeReceipt) {
  const cfg = config.getEppConfig(market);
  const url = policy.requireOrderProcess(info, cfg, id);
  const runId = process.env.EPP_RUN_ID;
  const auth = credentials.getBackOfficeAdminCredentials();
  if (auth.environment !== 's2' || !auth.username || !auth.password) {
    throw Error('BLOCKED: DST_EPP_ORDER_PROCESS_BACKOFFICE_ACCESS_REQUIRED');
  }
  if (info.timeout > 0 && info.timeout < 1500000) info.setTimeout(1500000);
  // Never install admin credentials in the EPP context or export its state.
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
    ...desktop.desktopOptions({ width: 1440, height: 1000 }),
  });
  try {
    const origin = new URL(url).origin;
    await context.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort('blockedbyclient'));
    const admin = await context.newPage();
    const orders = new BackOfficeSearchPage(admin, { url });
    await test.step('Verify S2 BackOffice order search before starting checkout', async () => {
      await orders.login({ ...auth, authority: 'admin' });
      await orders.expectPerspective('admin');
      await orders.openAdminOrders();
      await orders.openAdvancedSearch();
    });
    const started = Date.now();
    await placeReceipt(page, info, id);
    const window = policy.shippingWindow(
      attempts.confirmedEppOrderForRun(cfg, runId), market, runId, started, Date.now());
    const finalStatus = await test.step('Check the new order for Shipping Requested after 5–10 minutes', async () =>
      policy.verifyShipping(window, async orderCode => {
        // Reload the admin UI for a fresh reading, never the receipt or payment.
        await admin.goto(url, { waitUntil: 'domcontentloaded' });
        await orders.expectPerspective('admin');
        await orders.openAdminOrders();
        const row = await orders.searchAdminOrderAdvanced(orderCode);
        await orders.openAdminOrderByCode(orderCode, row);
        return orders.readOpenAdminOrderStatus(orderCode);
      }, observation => info.attach('S2 BackOffice order status', {
        body: JSON.stringify(observation), contentType: 'application/json',
      })));
    evidence.recordBusinessEvidence(info, { zephyrId: id, market, suite: 'DST', store: 'EPP',
      environment: 'S2', orderCode: window.orderCode, createdInThisExecution: true, finalStatus });
  } finally {
    await context.close();
  }
}
