import { expect } from '@playwright/test';
import mx from '../../utils/mxConfig';
import cardData from '../../utils/mxTestCard';
import debit from '../../utils/mxDstDebit.cjs';
import holds from '../../utils/qstSubmissionHold.cjs';
import evidence from '../../reporting/evidence/evidenceContext';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import { reachMxGuestStandardPayment } from './guestStandardPayment';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';
import { verifyMxHomeDelivery } from './dstHomeDelivery';
import { verifyMxGuestPickup } from './dstGuestPickup';
import { prepareReceiptInbox } from '../smb/dstOrderEmail';
import { reachMxEmailPayment } from './dstOrderEmail';

export async function placeMxReviewOrder(browser, info) {
  return placeGuestOrder(browser, info, 'SAM-25009');
}

export async function placeMxHomeDeliveryOrder(browser, info) {
  return placeGuestOrder(browser, info, 'SAM-24997');
}

export async function placeMxPickupOrder(browser, info) {
  return placeGuestOrder(browser, info, 'SAM-24998');
}

export async function placeMxConfirmationOrder(browser, info) {
  return placeGuestOrder(browser, info, 'SAM-25007');
}

export async function placeMxDebitOrder(browser, info) {
  return placeGuestOrder(browser, info, 'SAM-25003');
}

async function prepareDebit(payment, card, info) {
  const page = payment.page;
  const total = page.getByRole('heading', { name: /^Total con IVA$/i }).filter({ visible: true }).locator('..');
  const amount = debit.autoApprovedTotal(await total.innerText());
  await expect(payment.creditCardOption).toHaveAttribute('aria-expanded', 'true');
  await expect(payment.creditCardOption.locator('img.mx-UPPMercadoCC')).toHaveCount(1);
  const quote = page.waitForResponse(async r => {
    const url = new URL(r.url());
    if (url.origin !== 'https://api.mercadopago.com' || !url.pathname.endsWith('/payment_methods/installments') ||
        r.status() !== 200 || r.request().method() !== 'GET') return false;
    return debit.debitQuote(url.href, await r.json(), card.number);
  }, { timeout: 60000 }).then(() => true, () => false);
  // The shared form may also accept credit. Only the provider can prove debit.
  payment.selectInstallments = async () => {
    if (!await quote) throw Error('MX_DEBIT_PROVIDER_CLASSIFICATION_UNPROVEN');
    const combo = payment.installmentsCombobox.filter({ visible: true });
    if (await combo.count() && await combo.isEnabled()) {
      const single = combo.locator('option:not([disabled])').filter({ hasText: /^\s*1(?:\s|$)/ });
      await expect(single).toHaveCount(1);
      await combo.selectOption(await single.getAttribute('value'));
    }
  };
  await payment.fillCardData(card);
  await payment.validateCreditCardReady(card);
  if (!await quote || debit.autoApprovedTotal(await total.innerText()) !== amount) throw Error('MX_DEBIT_QUOTE_CHANGED');
  await expect(payment.creditCardOption).toHaveAttribute('aria-expanded', 'true');
  await info.attach('MX debit proof before placement', { contentType:'application/json',
    body:JSON.stringify({ paymentType:'debit_card', currency:'MXN', amount }) });
}

export async function placeMxEmailOrder(browser, info) {
  return placeGuestOrder(browser, info, 'SAM-25008');
}

export async function placeMxProcessOrder(browser, info, id, verify) {
  if (id !== 'SAM-25012' || typeof verify !== 'function') throw Error('MX_ORDER_PROCESS_BO_REQUIRED');
  return placeGuestOrder(browser, info, id, verify);
}

async function placeGuestOrder(browser, info, id, verify) {
  const scope = { 'SAM-25003': 'DEBIT', 'SAM-25012': 'PROCESS', 'SAM-24997': 'HOME', 'SAM-24998': 'PICKUP', 'SAM-25007': 'CONFIRMATION', 'SAM-25008': 'EMAIL', 'SAM-25009': 'REVIEW' }[id];
  const isDebit = scope === 'DEBIT';
  const env = process.env;
  if (!scope || env.DST_DIRECT_ORDER_ID !== id || env.DST_ENVIRONMENT !== 'S2' ||
      env.TEST_MARKET !== 'MX' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.ALLOW_PAYMENT_SUBMIT !== '1' || env.ALLOW_ORDER_SUBMIT !== '1' ||
      ((scope === 'PICKUP' || isDebit) && env.DST_PRIORITY !== 'P2') ||
      (scope === 'EMAIL' && (env.VALIDATE_ORDER_EMAIL !== '1' || env.DST_PRIORITY !== 'P2')) ||
      !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex) {
    throw Error('BLOCKED: MX_' + (scope || 'UNKNOWN') + '_DIRECT_S2_REQUIRED');
  }
  const config = mx.getMxConfig({ ...env, MX_QST_SKU: env.MX_QST_SKU || (scope === 'PICKUP' || isDebit ? 'SM-F956BDBMLTM' : 'SM-S936BDBMLTM') });
  const origin = 'https://stg2.shop.samsung.com';
  if (config.environment !== 'S2' || config.baseUrl.href !== origin + '/mx/' ||
      config.bootstrapUrl.href !== origin + '/getcookie.html' || config.cartUrl.href !== origin + '/mx/cart' ||
      config.pdpUrl.href !== origin + '/mx/p/' + config.sku) throw Error('MX_REVIEW_STORE_MISMATCH');

  // A new local run must not bypass a prior ambiguous debit submission.
  const hold = holds.submissionHold('MX', 'S2', id, isDebit ? { ...env, LOCAL_SAM_ORDER_RUN: '' } : env);
  hold.assertClear();
  if (isDebit) hold.assertNoKnownRejection();
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const page = await context.newPage();
    await verifyDstGuestIdentity(page, config, 'MX');
    const box = scope === 'EMAIL' ? await prepareReceiptInbox(page, 'MX') : null;
    const verifyDelivery = scope === 'PICKUP' ? verifyMxGuestPickup : verifyMxHomeDelivery;
    const delivery = scope === 'REVIEW' || scope === 'EMAIL' ? null : await verifyDelivery(page, config, info);
    if (scope === 'EMAIL') await reachMxEmailPayment(page, config, box.email);
    if (scope === 'REVIEW') await reachMxGuestStandardPayment(page, config, 'mx.dst.review.' + Date.now() + '@example.com', {
      delivery: 'STANDARD_OR_NEXT_DAY', acceptProductConditions: true,
    });
    const payment = new MarketPaymentPage(page, { market: 'MX', cardPanel: isDebit ? 'debit' : 'credit' });
    if (scope === 'EMAIL' || isDebit) payment.screenshot = async () => {};
    const card = isDebit ? debit.loadDebitFixture() : cardData.getMxTestCard();
    if (isDebit) {
      await debit.openDebitForm(payment, info);
      await prepareDebit(payment, card, info);
    } else {
      await payment.selectCreditCard();
      await payment.fillCardData(card);
      await payment.validateCreditCardReady(card);
    }
    await expect(page).toHaveURL(url => url.origin === origin && url.pathname === '/mx/checkout/one' &&
      url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
    hold.begin();
    const submitted = Date.now();
    const { orderCode } = await payment.placeOrderAndCapture();
    await payment.validateMxOrderConfirmation(orderCode);
    const publicCode = orderCode.split('_')[0];
    const main = page.getByRole('main');
    const receipt = main.getByText(publicCode, { exact: false }).filter({ visible: true }).first();
    await expect(receipt).toBeVisible();
    const proof = { suite: 'DST', market: 'MX', store: 'BASE_STORE', environment: 'S2',
      zephyrId: id, orderCode: publicCode, createdInThisExecution: true, confirmationValidated: true, ...delivery,
      ...(isDebit ? { paymentType:'debit_card' } : {}) };
    evidence.recordBusinessEvidence(info, proof);
    if (scope === 'CONFIRMATION' || scope === 'EMAIL' || scope === 'PROCESS' || isDebit) {
      // The public number is rendered separately from any internal suffix.
      // Reject a prefix of a different order, or a code seen only in the URL.
      await expect(receipt).toContainText(new RegExp('\\b' + publicCode + '(?:_\\d+)?\\b'));
      await info.attach('MX public order number', {
        body: JSON.stringify({ orderCode:publicCode, visibleOnConfirmation:true }), contentType:'application/json',
      });
      evidence.recordBusinessEvidence(info, { ...proof, orderNumberVisible:true });
    }
    if (scope === 'EMAIL') {
      const result = await box.verify(publicCode, info);
      if (result?.senderMatched !== true || result.confirmationSubject !== true || result.orderInMessage !== true) {
        throw Error('MX confirmation email not correlated. Do not submit again.');
      }
      evidence.recordBusinessEvidence(info, { ...proof, orderNumberVisible:true, confirmationEmailMatched:true });
    }
    if (scope === 'PROCESS') await verify(orderCode, submitted);
    if (scope !== 'REVIEW') return hold.confirmed(orderCode);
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
