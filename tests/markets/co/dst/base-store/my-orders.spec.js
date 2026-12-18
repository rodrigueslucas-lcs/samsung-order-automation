import { test, expect } from '@playwright/test';
import MyOrdersPage from '../../../../../pages/MyOrdersPage';
import MarketPaymentPage from '../../../../../pages/MarketPaymentPage';
import coConfig from '../../../../../config/markets/co';
import coAuth from '../../../../../utils/coAuthState';
import coTestCard from '../../../../../utils/coTestCard';
import holds from '../../../../../utils/qstSubmissionHold.cjs';
import { addConfiguredProductToCoCart } from '../../qst/base-store/coQstFlows';
import { reachDelivery } from '../../../../../flows/smb/dstQuickWins';
import { continueCoDstPayment } from '../../../../../flows/smb/dstAddressJourney';
import reminder from '../../../../../flows/co/notificationReminder.cjs';
import history from '../../../../../flows/co/dstOrderHistory.cjs';
import evidence from '../../../../../reporting/evidence/evidenceContext';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 600000 });
test('SAM-24877 @dst @co @base-store @p2 @registered @destructive - My Orders shows the new and previous orders', async ({ page }, info) => {
  const config = coConfig.getCoQstConfig();
  history.requireCoOrderHistory(config, info);
  const hold = holds.submissionHold('CO', 'S2', 'SAM-24877');
  hold.assertClear();
  if (!coAuth.hasCoAuthState()) throw Error('BLOCKED: CO FIRST authenticated state required.');
  const auth = coAuth.getCoAuthState();
  await auth.installPersistedBrowserState(page.context(), page);
  await auth.validateAuthenticatedSession(page);
  await page.keyboard.press('Escape');
  await reminder.installCoNotificationReminder(page);

  const orders = new MyOrdersPage(page, { market: 'co', origin: config.baseUrl.origin });
  await orders.openMyOrders();
  await expect.poll(async () => (await orders.visibleOrderCodes()).length,
    { timeout: 45000, message: 'Previous order required before checkout' }).toBeGreaterThan(0);
  const previous = await orders.visibleOrderCodes();
  const card = coTestCard.getCoTestCard();
  await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' });
  const main = page.getByRole('main');
  const empty = main.getByText(/carrito.*vac[ií]o|no hay productos/i).first();
  const remove = main.getByRole('button', { name: /^(Remove|Eliminar)$/i }).first();
  await expect(empty.or(remove).first()).toBeVisible({ timeout: 60000 });
  if (!await empty.isVisible() || await remove.isVisible()) {
    throw Error('BLOCKED: SAM-24877 requires an empty cart. Existing entries preserved.');
  }
  const cart = await addConfiguredProductToCoCart(page, config);
  await cart.validateProductInCart();
  await expect(page.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
  await reachDelivery(page, cart, 'CO');
  await continueCoDstPayment(page, config, { market: 'CO', store: 'BASE_STORE' });
  const payment = new MarketPaymentPage(page, { market: 'CO' });
  await payment.selectCreditCard();
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  await expect(page).toHaveURL(url => url.origin === config.baseUrl.origin && url.pathname === '/co/checkout/one' &&
    url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
  hold.begin();
  const { orderCode } = await payment.placeOrderAndCapture({
    orderResponsePathPattern: /^\/tokocommercewebservices\/v2\/co\/users\/[^/]+\/orders\/[^/]+$/i,
  });
  expect(orderCode).toMatch(/^CO\d{6}-\d{8}(?:_\d+)?$/);
  await expect(page).toHaveURL(url => url.origin === config.baseUrl.origin && /^\/co\/(?:checkout\/)?orderConfirmation(?:;|$)/i.test(url.pathname),
    { timeout: 90000 });
  await expect(page.getByText(orderCode.split('_')[0], { exact: false }).filter({ visible: true }).first())
    .toBeVisible({ timeout: 90000 });
  hold.confirmed(orderCode);
  evidence.recordBusinessEvidence(info, { market: 'CO', environment: 'S2', orderCode, sku: config.sku, authorizedSubmit: true });
  await info.attach('CO confirmed order', { body: JSON.stringify({ orderCode, sku: config.sku }), contentType: 'application/json' });
  await orders.openMyOrders();
  await orders.waitForOrder(orderCode, { attempts: 5, intervalMs: 10000 });
  await expect.poll(async () => history.coHistoryProof(previous, orderCode, await orders.visibleOrderCodes()),
    { timeout: 30000, message: 'My Orders must show the confirmed ID and an earlier order together' }).toBe(true);
  await info.attach('CO My Orders lookup', {
    body: JSON.stringify({ orderCode, previousOrderVisible: true, route: orders.routes.orders }), contentType: 'application/json',
  });
});
