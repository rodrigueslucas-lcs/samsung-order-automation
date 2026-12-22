import { test, expect } from './mx.auth.fixture';
import { reachRegisteredPaymentViaUi } from '../../../../../flows/mx/registeredCart';
import direct from '../../../../../utils/mxRegisteredOrder.cjs';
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
  const hold = holds.submissionHold('MX', 'S2', 'SAM-24966', { ...process.env, LOCAL_SAM_ORDER_RUN: '' });
  holds.submissionHold('MX', 'S2', 'SAM-25002', { ...process.env, LOCAL_SAM_ORDER_RUN: '' }).assertClear();
  hold.assertClear();
  const orders = new MyOrdersPage(page, { market: 'mx', origin: config.baseUrl.origin });
  await orders.openMyOrders();
  await expect.poll(async () => (await orders.visibleOrderCodes()).length,
    { timeout: 45000, message: 'Previous order required before checkout' }).toBeGreaterThan(0);
  const previous = await orders.visibleOrderCodes();
  const card = cardData.getMxTestCard();
  await reachRegisteredPaymentViaUi(page, config, true);
  const total = page.getByRole('heading', { name: /^Total con IVA$/i }).filter({ visible: true }).locator('..');
  const amount = direct.autoApprovedTotal(await total.innerText());
  const payment = new MarketPaymentPage(page, { market: 'MX', cardPanel: 'credit' });
  payment.screenshot = async () => {};
  await payment.selectCreditCard();
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  expect(new URL(page.url()).origin).toBe(config.baseUrl.origin);
  expect(new URL(page.url()).pathname).toMatch(/^\/mx\/checkout\//);
  expect(new URL(page.url()).searchParams.get('step')).toBe('CHECKOUT_STEP_PAYMENT');
  await expect(payment.creditCardOption).toHaveAttribute('aria-expanded', 'true');
  expect(direct.autoApprovedTotal(await total.innerText())).toBe(amount);
  hold.begin();
  const { orderCode } = await payment.placeOrderAndCapture();
  expect(orderCode).toMatch(/^MX\d{6}-\d{8}(?:_\d+)?$/);
  expect(previous.map(code => code.split('_')[0])).not.toContain(orderCode.split('_')[0]);
  const confirmation = await payment.validateMxOrderConfirmation(orderCode);
  expect(confirmation.confirmationValidated).toBe(true);
  hold.confirmed(orderCode);
  evidence.recordBusinessEvidence(info, { market: 'MX', environment: 'S2', orderCode, sku, authorizedSubmit: true });
  await info.attach('MX confirmed order', { body: JSON.stringify({ orderCode, sku, amount, currency: 'MXN', confirmationValidated: true }), contentType: 'application/json' });
  const reads = await history.observeHistory(orders, previous, orderCode);
  await info.attach('MX history observations', { body: JSON.stringify(reads), contentType: 'application/json' });
  expect(reads.at(-1)?.proven, 'My Orders must show the confirmation ID and at least one earlier purchase together').toBe(true);
  await info.attach('MX My Orders lookup', {
    body: JSON.stringify({ orderCode, previousOrderVisible: true, route: orders.routes.orders }), contentType: 'application/json'
  });
});
