import { test, expect } from './mx.auth.fixture';
import { reachMxRegisteredPayment } from './mxFlows';
import { mxQstCart } from '../../qst/base-store/mxQstFlows';
import MyOrdersPage from '../../../../../pages/MyOrdersPage';
import MarketPaymentPage from '../../../../../pages/MarketPaymentPage';
import cardData from '../../../../../utils/mxTestCard';
import holds from '../../../../../utils/qstSubmissionHold.cjs';
import history from '../../../../../utils/dstOrderHistory.cjs';
import evidence from '../../../../../reporting/evidence/evidenceContext';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0 });
test('SAM-24966 @dst @mx @base-store @p2 @registered @destructive - My Orders shows the new and previous orders', async ({ page, mxConfig }, info) => {
  const sku = process.env.MX_QST_SKU || process.env.MX_SMOKE_SKU || 'SM-F956BDBMLTM';
  const config = { ...mxConfig, sku, pdpUrl: new URL('/mx/p/' + sku, mxConfig.baseUrl) };
  history.requireMxOrderHistory(config, info);
  const hold = holds.submissionHold('MX', 'S2', 'SAM-24966');
  hold.assertClear();
  const orders = new MyOrdersPage(page, { market: 'mx', origin: config.baseUrl.origin });
  await orders.openMyOrders();
  await expect.poll(async () => (await orders.visibleOrderCodes()).length,
    { timeout: 45000, message: 'Previous order required before checkout' }).toBeGreaterThan(0);
  const previous = await orders.visibleOrderCodes();
  const { productEntries } = await mxQstCart(page, config).loadMxCartState();
  if (productEntries.length) throw Error('BLOCKED: SAM-24966 requires an empty cart. Existing entries preserved.');
  const card = cardData.getMxTestCard();
  await reachMxRegisteredPayment(page, config);
  const payment = new MarketPaymentPage(page, { market: 'MX', cardPanel: 'credit' });
  await payment.selectCreditCard();
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  expect(new URL(page.url()).origin).toBe(config.baseUrl.origin);
  expect(new URL(page.url()).pathname).toMatch(/^\/mx\/checkout\//);
  hold.begin();
  const { orderCode } = await payment.placeOrderAndCapture();
  expect(orderCode).toMatch(/^MX\d{6}-\d{8}(?:_\d+)?$/);
  expect(previous).not.toContain(orderCode);
  const confirmation = await payment.validateMxOrderConfirmation(orderCode);
  expect(confirmation.confirmationValidated).toBe(true);
  hold.confirmed(orderCode);
  evidence.recordBusinessEvidence(info, { market: 'MX', environment: 'S2', orderCode, sku, authorizedSubmit: true });
  await info.attach('MX confirmed order', { body: JSON.stringify({ orderCode, sku }), contentType: 'application/json' });
  await orders.openMyOrders();
  await orders.waitForOrder(orderCode, { attempts: 5, intervalMs: 10000 });
  await expect.poll(async () => history.mxHistoryProof(previous, orderCode, await orders.visibleOrderCodes()),
    { timeout: 30000, message: 'My Orders must show the confirmation ID and at least one earlier purchase together' }).toBe(true);
  await info.attach('MX My Orders lookup', {
    body: JSON.stringify({ orderCode, previousOrderVisible: true, route: orders.routes.orders }), contentType: 'application/json'
  });
});
