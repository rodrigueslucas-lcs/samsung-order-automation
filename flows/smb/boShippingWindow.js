import { test } from '@playwright/test';
import BackOfficeSearchPage from '../../pages/BackOfficeSearchPage';
import desktop from '../../utils/desktopViewport.cjs';
import policy from '../../utils/boShippingWindow.cjs';

export async function withShippingCheck(browser, info, auth, checkout) {
  const url = policy.s2;
  if (auth.environment !== 's2' || !auth.username || !auth.password || process.env.BACKOFFICE_ENV !== 's2' ||
      (process.env.BACKOFFICE_URL && process.env.BACKOFFICE_URL !== url)) {
    throw Error('BLOCKED: ORDER_PROCESS_S2_BACKOFFICE_ACCESS_REQUIRED');
  }
  if (info.timeout > 0 && info.timeout < 1500000) info.setTimeout(1500000);
  // Never install admin credentials in the storefront context or export its state.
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
      try {
        await orders.login({ ...auth, authority: 'admin' });
      } catch (error) {
        if (error.message !== 'BackOffice rejected this login attempt; the native authentication response reported login_error. No automatic credential retry.') throw error;
        await info.attach('S2 BackOffice login rejected', {
          body: JSON.stringify({ response:'login_error', checkoutStarted:false }), contentType:'application/json',
        });
        throw Error('BLOCKED: S2 BackOffice login_error before checkout. Renew admin credentials before retrying.');
      }
      await orders.expectPerspective('admin');
      await orders.openAdminOrders();
      await orders.ensureAdminBasicSearch();
    });
    return await checkout(async window => {
      return test.step('Check the new order for Shipping Requested after 5 to 10 minutes', async () =>
        policy.verifyShipping(window, async orderCode => {
          // Reload only the admin UI, never the receipt or payment page.
          if (new URL(admin.url()).origin !== origin) throw Error('ORDER_PROCESS_ADMIN_ORIGIN_CHANGED');
          await admin.reload({ waitUntil: 'domcontentloaded' });
          await orders.expectPerspective('admin');
          await orders.openAdminOrders();
          // The advanced grid can reset its criterion when the view is restored.
          // Basic search also returns split orders. Require the exact receipt row.
          const row = await orders.searchAdminOrder(orderCode);
          await orders.openAdminOrderByCode(orderCode, row);
          return orders.readOpenAdminOrderStatus(orderCode);
        }, observation => info.attach('S2 BackOffice order status', {
          body: JSON.stringify(observation), contentType: 'application/json',
        })));
    });
  } finally {
    await context.close();
  }
}
