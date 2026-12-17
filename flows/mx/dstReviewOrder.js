import { expect } from '@playwright/test';
import mx from '../../utils/mxConfig';
import cardData from '../../utils/mxTestCard';
import holds from '../../utils/qstSubmissionHold.cjs';
import evidence from '../../reporting/evidence/evidenceContext';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import { reachMxGuestStandardPayment } from './guestStandardPayment';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

const id = 'SAM-25009';

export async function placeMxReviewOrder(browser, info) {
  const env = process.env;
  if (env.DST_DIRECT_ORDER_ID !== id || env.DST_ENVIRONMENT !== 'S2' ||
      env.TEST_MARKET !== 'MX' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.ALLOW_PAYMENT_SUBMIT !== '1' || env.ALLOW_ORDER_SUBMIT !== '1' ||
      !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex) {
    throw Error('BLOCKED: MX_REVIEW_DIRECT_S2_REQUIRED');
  }
  const config = mx.getMxConfig({ ...env, MX_QST_SKU: env.MX_QST_SKU || 'SM-S936BDBMLTM' });
  const origin = 'https://stg2.shop.samsung.com';
  if (config.environment !== 'S2' || config.baseUrl.href !== origin + '/mx/' ||
      config.bootstrapUrl.href !== origin + '/getcookie.html' || config.cartUrl.href !== origin + '/mx/cart' ||
      config.pdpUrl.href !== origin + '/mx/p/' + config.sku) throw Error('MX_REVIEW_STORE_MISMATCH');

  const hold = holds.submissionHold('MX', 'S2', id);
  hold.assertClear();
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const page = await context.newPage();
    await verifyDstGuestIdentity(page, config, 'MX');
    await reachMxGuestStandardPayment(page, config, 'mx.dst.review.' + Date.now() + '@example.com', {
      delivery: 'STANDARD_OR_NEXT_DAY', acceptProductConditions: true,
    });
    const payment = new MarketPaymentPage(page, { market: 'MX', cardPanel: 'credit' });
    const card = cardData.getMxTestCard();
    await payment.selectCreditCard();
    await payment.fillCardData(card);
    await payment.validateCreditCardReady(card);
    await expect(page).toHaveURL(url => url.origin === origin && url.pathname === '/mx/checkout/one' &&
      url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
    hold.begin();
    const { orderCode } = await payment.placeOrderAndCapture();
    await payment.validateMxOrderConfirmation(orderCode);
    const publicCode = orderCode.split('_')[0];
    const main = page.getByRole('main');
    const receipt = main.getByText(publicCode, { exact: false }).filter({ visible: true }).first();
    await expect(receipt).toBeVisible();
    const proof = { suite: 'DST', market: 'MX', store: 'BASE_STORE', environment: 'S2',
      zephyrId: id, orderCode: publicCode, createdInThisExecution: true, confirmationValidated: true };
    evidence.recordBusinessEvidence(info, proof);
    const name = /^(?:Revisar|Ver|Consultar) (?:mis |mi |el |los |la |las )?(?:pedidos?|[o\u00f3]rdenes|orden)$|^Review (?:the )?orders?$/i;
    const review = main.getByRole('button', { name }).or(main.getByRole('link', { name })).filter({ visible: true });
    try {
      await expect(review).toBeVisible({ timeout: 30000 });
      await expect(receipt).toBeVisible();
      await info.attach('MX review order', { body: await review.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
      evidence.recordBusinessEvidence(info, { ...proof, reviewOrderVisible: true });
    } finally {
      const labels = (await page.locator('main a:visible, main button:visible').allTextContents())
        .map(text => text.trim()).filter(text => /^[\p{L} ]{3,45}$/u.test(text) && /orden|pedido|order|compra/i.test(text));
      await info.attach('MX receipt actions', { body: JSON.stringify(labels), contentType: 'application/json' });
    }
    hold.confirmed(orderCode);
  } finally {
    await context.close();
  }
}
