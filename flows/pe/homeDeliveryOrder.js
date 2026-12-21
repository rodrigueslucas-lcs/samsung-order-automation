import {test, expect} from '@playwright/test';
import {reachPeGuestPayment} from './storefrontCheckout';
import {testData} from '../../utils/testData';
import OrderConfirmationPage from '../../pages/OrderConfirmationPage';
import attempts from '../../utils/peCardOrderAttempt.cjs';
import submission from '../../utils/qstSubmissionHold.cjs';
import guards from '../../utils/destructiveGuards';
import evidence from '../../utils/peBusinessEvidence.cjs';
import business from '../../reporting/evidence/evidenceContext';
import { preparePeTracking } from './dstGuestTracking';
import { reachPePickupPayment } from './dstGuestPickup';
import pickup from '../../utils/peGuestPickup.cjs';
import shipping from '../../utils/boShippingWindow.cjs';

const reviewId = 'SAM-25101';
const emailId = 'SAM-25100';
const trackId = 'SAM-25102';

async function selectedDelivery(page, checkout, address) {
  await checkout.validateAddressValues(address);
  const panel = page.getByRole('tabpanel', {name:'Envío', exact:true});
  const selected = panel.locator('input[name$="delivery_mode_option"]:checked');
  await expect(selected).toHaveCount(1);
  const label = selected.locator('xpath=ancestor::label[1]');
  await expect(label).toBeVisible();
  await expect(label).toContainText(/Env[ií]o regular/i);
  await expect(label).toContainText(/Gratis|S\/.?\s*[\d,.]+/i);
  await expect(page.getByText(/autorizo el tratamiento/i).filter({visible:true}).first()).toBeVisible();
  await expect(page.getByText(/declaro que he le[ií]do/i).filter({visible:true}).first()).toBeVisible();
  for (const name of ['marketingOptIn','termsAndCondition']) {
    await expect(page.locator('input[name="'+name+'"]')).toBeChecked();
  }
}

export async function verifyPeHomeOrder(page, config, info, id = 'SAM-25090', verifyShipping) {
  const processOrder = id === 'SAM-25104';
  if (!['SAM-25090', 'SAM-25104', reviewId, trackId, emailId].includes(id)) throw Error('PE_HOME_ORDER_SCOPE');
  if (processOrder && (typeof verifyShipping !== 'function' || process.env.TEST_SUITE !== 'P1/QST' ||
      process.env.TEST_MARKET !== 'PE' || process.env.TEST_STORE !== 'BASE_STORE')) throw Error('PE_BO_CHECK_REQUIRED');
  if (!processOrder && id !== 'SAM-25090' && (process.env.DST_DIRECT_ORDER_ID !== id || process.env.DST_ENVIRONMENT !== 'S2' ||
      process.env.TEST_SUITE !== 'DST' || process.env.TEST_MARKET !== 'PE' || process.env.TEST_STORE !== 'BASE_STORE')) {
    throw Error(id === trackId ? 'BLOCKED: PE_TRACK_DIRECT_S2_REQUIRED' : 'BLOCKED: PE_REVIEW_DIRECT_S2_REQUIRED');
  }
  if (config.environment !== 'S2' || config.baseUrl.href !== 'https://stg2.shop.samsung.com/pe/' ||
      !info.title.startsWith(id+' ') || info.retry || info.repeatEachIndex) throw Error('PE_HOME_SINGLE_S2_REQUIRED');
  const hold = submission.submissionHold('PE', config.environment, id);
  hold.assertClear();
  if (id !== 'SAM-25090') {
    guards.requireOptIn('ALLOW_ORDER_SUBMIT','PE DST guest order');
    attempts.assertAvailable(config, { id });
  }
  const emailOnly = id === emailId;
  if (emailOnly && process.env.VALIDATE_ORDER_EMAIL !== '1') throw Error('BLOCKED: PE_ORDER_EMAIL_OPT_IN_REQUIRED');
  const tracking = id === trackId || emailOnly ? await preparePeTracking(page, config, info, emailOnly) : null;
  const entered = emailOnly ? { ...testData.address, street:'Calle Prueba Automatizada', number:'123' } : testData.address;
  const {payment} = await reachPeGuestPayment(page, config, {
    trackingInbox:tracking?.inbox,
    address:entered, requireQuantityOne:true, verifyDelivery:(p, c) => selectedDelivery(p, c, entered),
    expectedPaymentMode:/Tarjeta de Cr[eé]dito \/ D[eé]bito/i,
  });
  await test.step('Match the collapsed home address and delivery promise before paying', async () => {
    const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    const address = delivery.locator('.address-details__delivery-address .address__formatted-address:visible');
    await expect(address).toBeVisible({timeout:30000});
    const text = (await address.innerText()).toUpperCase().replace(/\s+/g,' ');
    for (const key of ['street','number','district','province','department']) {
      const part = String(entered[key]).trim().toUpperCase();
      expect(part.length > 0 && text.includes(part), 'Collapsed shipping address must match '+key).toBe(true);
    }
    await expect(delivery).toContainText(/La entrega de tu producto.*\d{1,2} de \w+ de \d{4}/i);
    await expect(page.locator('.cx-summary-label').filter({hasText:/Env[ií]o regular/i,visible:true}).first()).toBeVisible();
    await info.attach('PE selected delivery', {body:await delivery.screenshot({animations:'disabled',mask:[address,page.locator('input, .address__formatted-address')]}),contentType:'image/png'});
  });
  return submitGuestOrder(page, config, info, id, hold, payment, tracking, verifyShipping);
}

export async function verifyPePickupOrder(page, config, info) {
  pickup.assertDirect(config, info);
  const id = pickup.id;
  const hold = submission.submissionHold('PE', config.environment, id);
  hold.assertClear();
  attempts.assertAvailable(config, { id });
  const payment = await reachPePickupPayment(page, config, info);
  return submitGuestOrder(page, config, info, id, hold, payment);
}

async function submitGuestOrder(page, config, info, id, hold, payment, tracking, verifyShipping) {
  guards.requireOptIn('ALLOW_ORDER_SUBMIT','PE guest order');
  attempts.assertAvailable(config, {id});
  await payment.selectCreditCard();
  await payment.fillCardData(testData.card);
  await payment.validateCreditCardReady(testData.card);
  await expect(page).toHaveURL(config.baseUrl.href+'checkout/one?step=CHECKOUT_STEP_PAYMENT');
  hold.begin();
  const journal = attempts.begin(page, config, {id});
  tracking?.arm();
  const submit = () => payment.placeOrderAndCapture({
      orderCodePattern:/\bPE\d{6}-\d{8}(?=_|\b)/i,
      orderResponsePathPattern:/^\/tokocommercewebservices\/v2\/pe\/users\/[^/]+\/orders\/[^/]+$/i,
      submitResponsePathPattern:/^\/tokocommercewebservices\/v2\/pe\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/pe-mercadoCC\/submitOrder$/i,
  });
  const submitted = Date.now();
  const result = await test.step('Submit once and capture the new Samsung order', () => tracking
    ? submit()
    : evidence.captureBusinessExchange(page, info, 'Order Submit', submit, {matcher:/submitOrder|\/orders(?:\/|$)/i}));
  journal.observe(result.orderCode);
  const visible = await new OrderConfirmationPage(page).validateOrderCreated();
  expect(new URL(page.url()).origin).toBe(config.baseUrl.origin);
  expect(new URL(page.url()).pathname).toMatch(/^\/pe\//);
  expect(visible.replace(/^PE/i,'').split('_')[0]).toBe(result.orderCode.slice(2).split('_')[0]);
  const confirmed = Date.now();
  const proof = {sku:config.sku, orderCode:result.orderCode,
    // Reconciliation reads the failed test row even when the inbox wait never returns.
    ...(id === emailId ? { suite:'DST', zephyrId:id, market:'PE', store:'BASE_STORE', environment:config.environment } : {}),
    ...(id === pickup.id ? { storePickup:true, collapsedPickupMatched:true } : { homeDelivery:true, deliveryAddressMatched:true }),
    paymentMode:'pe-mercadoCC', authorizedSubmit:true, confirmationValidated:true};
  await evidence.attachOrderEvidence(info, proof);
  business.recordBusinessEvidence(info, proof);
  if (id === reviewId) {
    await test.step('Review the Order is visible on the same receipt', async () => {
      const name = /^Revisar pedidos$/i;
      const review = page.getByRole('button', { name }).or(page.getByRole('link', { name }));
      await expect(review).toBeVisible({ timeout: 30000 });
      await expect(page.getByText(result.orderCode, { exact: true }).first()).toBeVisible();
      await info.attach('PE Revisar pedidos', { body: await review.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
      business.recordBusinessEvidence(info, { suite:'DST', zephyrId:id, market:'PE', store:'BASE_STORE',
        orderCode:result.orderCode, reviewOrderVisible:true, confirmationValidated:true });
    });
  }
  if (tracking) await tracking.verify(result.orderCode);
  if (id === 'SAM-25104') {
    const finalStatus = await verifyShipping(shipping.statusWindow(result.orderCode, submitted, confirmed));
    business.recordBusinessEvidence(info, { ...proof, finalStatus });
  }
  journal.confirm(result.orderCode);
  hold.confirmed(result.orderCode);
}
