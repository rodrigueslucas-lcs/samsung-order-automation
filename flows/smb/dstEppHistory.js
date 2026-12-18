import { expect } from '@playwright/test';
import MyOrdersPage from '../../pages/MyOrdersPage';
import history from '../../utils/dstEppHistory.cjs';

const ordersName = /^(?:(?:Mis )?pedidos|Mis [oó]rdenes|My Orders)$/i;

async function openProgrammeOrders(page, config, info) {
  const scope = value => history.assertHistoryScope(config, info, value);
  scope(page.url());
  // Use the storefront's own account menu. MyOrdersPage.openMyOrders would
  // navigate to the Base Store and could include a different order history.
  const profile = page.getByRole('button', { name: 'My Profile', exact: true });
  if (!await profile.isVisible()) {
    scope(config.pdpUrl.href);
    await page.goto(config.pdpUrl.href, { waitUntil: 'domcontentloaded' });
    scope(page.url());
  }
  await page.mouse.move(0, 0);
  await profile.hover({ timeout: 30000 });
  const menu = page.locator('[role="menu"].profile-menu:not(.mat-menu-panel-exit-animation):not(.mat-menu-panel-animating)')
    .filter({ visible: true }).last();
  if (!await menu.isVisible()) await profile.click();
  const item = menu.getByText(ordersName, { exact: true }).filter({ visible: true });
  await expect(item).toBeVisible();
  const href = await item.evaluate(node => node.closest('a[href]')?.href || null);
  if (href) scope(href);
  await item.click();
  const title = page.getByRole('main').getByRole('heading', { name: ordersName }).first();
  await expect(title).toBeVisible({ timeout: 45000 });
  scope(page.url());
  const orders = new MyOrdersPage(page, { market: config.market, origin: config.rootUrl.origin });
  return async () => {
    scope(page.url());
    if (!await title.isVisible()) return [];
    return orders.visibleOrderCodes();
  };
}

export async function readPreviousEppOrders(page, config, info) {
  const read = await openProgrammeOrders(page, config, info);
  await expect.poll(async () => (await read()).length, {
    timeout: 45000, message: 'EPP must show a previous order before adding a product',
  }).toBeGreaterThan(0);
  const previous = await read();
  if (!previous.length) throw Error('BLOCKED: DST_EPP_PREVIOUS_ORDER_REQUIRED');
  return previous;
}

export async function verifyEppOrderHistory(page, config, info, previous, orderCode) {
  const read = await openProgrammeOrders(page, config, info);
  // Refresh only the authenticated history view if indexing lags confirmation.
  const historyPath = new URL(page.url()).pathname;
  let first = true;
  await expect.poll(async () => {
    history.assertHistoryScope(config, info, page.url());
    if (new URL(page.url()).pathname !== historyPath) throw Error('DST_EPP_HISTORY_ROUTE_CHANGED');
    if (!first) {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await expect(page.getByRole('main').getByRole('heading', { name: ordersName }).first()).toBeVisible({ timeout: 30000 });
    }
    first = false;
    return history.historyProof(config.market, previous, orderCode, await read());
  }, { timeout: 90000, intervals: [5000, 10000, 15000],
    message: 'EPP My Orders must show the current and an earlier order together' }).toBe(true);
  await info.attach(config.market + ' EPP My Orders', {
    body: JSON.stringify({ market: config.market, program: config.program, orderCode, previousOrderVisible: true }),
    contentType: 'application/json',
  });
}
