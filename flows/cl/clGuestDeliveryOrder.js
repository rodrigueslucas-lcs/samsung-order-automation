import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import clConfig from '../../config/markets/cl';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import evidence from '../../reporting/evidence/evidenceContext';
import sandbox from '../../utils/clTestCard.cjs';
import guards from '../../utils/destructiveGuards';
import submission from '../../utils/qstSubmissionHold.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';
import { prepareReceiptInbox } from '../smb/dstOrderEmail';
import safety from '../smb/dstPilotSafety';
import { reachClGuestPayment } from './qstGuestDesktop';
import { reachClPickupPayment } from './clGuestPickup';
import { verifyClGuestOpinion } from './dstGuestOpinion';
import offer from '../../utils/clInstallmentOffer.cjs';
import policy from './dstGuestSubmit.cjs';
import { withShippingCheck } from '../smb/boShippingWindow';
import shipping from '../../utils/boShippingWindow.cjs';
import adminCredentials from '../../utils/backofficeAdminCredentials';

const base = 'https://stg2.shop.samsung.com/cl/';

function isClConfirmation(url) {
  return url.href.startsWith(base) && /confirmation|confirmacion|checkout\/order|success/i.test(url.pathname);
}

async function captureClOrderNumber(page, number) {
  // CL replaces the initial order link when the order GET resolves. The
  // locator can resolve the replacement, but an in-flight capture cannot.
  const capture = () => number.screenshot({ animations:'disabled', timeout:10000 });
  try {
    return await capture();
  } catch (error) {
    if (!/locator\.screenshot: Element is not attached to the DOM/i.test(error.message)) throw error;
    await expect(page).toHaveURL(isClConfirmation, { timeout:5000 });
    await expect(number).toBeVisible({ timeout:10000 });
    return capture();
  }
}

async function verifyHomeDelivery(page, info, stage) {
  if (stage === 'delivery') {
    const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    await expect(shipping.getByRole('tabpanel', { name:'Envío', exact:true })).toBeVisible();
    await expect(shipping.locator('input[name="line2"]:visible').first()).toHaveValue('QA AUTOMATION SHIPPING');
    await expect(shipping.locator('input[name="line1"]:visible').first()).toHaveValue('123');
    const terms = shipping.getByRole('checkbox', { name:/^Acepto los t[eé]rminos y condiciones de Samsung\.com\/cl/i });
    await expect(shipping.getByRole('link', { name:/^t[eé]rminos y condiciones$/i })).toBeVisible();
    // The hidden Material input may be covered during delivery updates.
    // Use its own visible checkbox target, keeping actionability checks enabled.
    await expect(terms).toBeEnabled();
    if (!await terms.isChecked()) {
      const target = terms.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox');
      await target.click({ timeout: 15000 });
    }
    await expect(terms).toBeChecked();
  }
  if (stage === 'payment') {
    const address = page.locator('.address-details__delivery-address .address__formatted-address:visible');
    await expect(address).toBeVisible({ timeout:60000 });
    const destination = /^123,\s*QA AUTOMATION SHIPPING,\s*Alhu[eé],\s*Metropolitana de Santiago,\s*Chile\b/i;
    await expect.poll(async () => destination.test((await address.innerText()).trim()),
      { message:'Collapsed CL home address must match the selected street, number, town, region and country.' }).toBe(true);
    const mode = page.locator('.text-date:visible').filter({ hasText:/Entrega d[ií]a siguiente|Despacho est[aá]ndar/i }).first();
    await expect(mode).toBeVisible({ timeout:30000 });
    await expect(page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] input[name="line2"]:visible')).toHaveCount(0);
    await info.attach('CL-home-delivery-service', { body:await mode.screenshot(), contentType:'image/png' });
    evidence.recordBusinessEvidence(info, { homeDelivery:true, deliveryTermsChecked:true, collapsedAddressValidated:true });
  }
}

async function chooseInstallments(page, payment, info) {
  const total = page.locator('.summary-total__amount:visible');
  const control = payment.installmentsCombobox;
  await expect(total).toBeVisible({timeout:30000});
  await expect(control).toBeVisible({timeout:30000});
  const displayed = (await total.innerText()).trim();
  const labels = await control.locator('option').evaluateAll(options =>
    options.map(option => option.disabled || !option.value ? '' : option.textContent.trim()));
  const choice = offer.atCashPrice(labels, displayed);
  if (!choice) throw Error('BLOCKED: CL card has no multi-installment offer matching both cash and checkout totals.');
  await control.selectOption({index:choice.index});
  await expect(control.locator('option:checked')).toHaveText(labels[choice.index]);
  await expect(total).toHaveText(displayed);
  await expect(payment.placeOrderButton).toBeEnabled({ timeout:30000 });
  const proof = { currency:'CLP', installments:choice.count, monthly:choice.monthly,
    cashTotal:choice.total, financedTotal:choice.total, checkoutTotal:displayed };
  await info.attach('CL-installment-totals', {body:JSON.stringify(proof), contentType:'application/json'});
  await info.attach('CL-installment-offer', {body:await control.screenshot(), contentType:'image/png'});
  evidence.recordBusinessEvidence(info, proof);
  return async () => {
    await expect(control.locator('option:checked')).toHaveText(labels[choice.index]);
    await expect(total).toHaveText(displayed);
  };
}

async function submitOnce(page, payment, guard, info) {
  let receipt;
  const observe = response => {
    if (receipt || !guard.matchesSubmit(response)) return;
    receipt = response.json().catch(() => null).then(async body => {
      const businessCode = /^\d{3}$/.test(String(body?.code)) ? String(body.code) : undefined;
      await info.attach('CL-guest-submit-response', {
        body: JSON.stringify({ method:'POST', endpoint: new URL(response.url()).pathname.split('/').slice(-2).join('/'),
          httpStatus:response.status(), businessCode }),
        contentType:'application/json',
      });
      if (!response.ok() || businessCode && !businessCode.startsWith('2')) {
        const alert = page.locator('[role=alert]:visible, [role=status]:visible, .alert-danger:visible')
          .filter({ hasText:/error|problema|reintenta|lo sentimos|transacci[oó]n/i }).first();
        const image = await alert.screenshot({ timeout:7000, animations:'disabled',
          mask:[page.locator('iframe, input, textarea'), page.getByText(/[^\s@]+@[^\s@]+/)] }).catch(() => null);
        if (image) await info.attach('CL-guest-payment-alert', { body:image, contentType:'image/png' });
      }
    });
  };
  page.on('response', observe);
  try {
    await guard.arm();
    const result = await payment.placeOrderAndCapture({
      orderResponsePathPattern: /^\/tokocommercewebservices\/v2\/cl\/users\/[^/]+\/orders\/[^/]+$/i,
    });
    expect(guard.sent()).toBe(true);
    return result;
  } finally {
    page.off('response', observe);
    await receipt;
  }
}

async function prepareClReceipt(page) {
  const box = await prepareReceiptInbox(page, 'CL');
  if (!/^cl-[a-f0-9]{20}@mailinator\.com$/.test(box?.email) || typeof box.verify !== 'function') {
    throw Error('BLOCKED: CL requires a fresh verified QA mailbox before checkout.');
  }
  await page.bringToFront();
  return box;
}

async function verifyClReceipt(box, orderCode, info) {
  const publicCode = orderCode.split('_')[0];
  if (!/^CL\d{6}-\d{8}$/.test(publicCode)) throw Error('CL receipt requires a confirmed CL order.');
  const proof = await box.verify(publicCode, info);
  if (proof?.senderMatched !== true || proof.confirmationSubject !== true || proof.orderInMessage !== true) {
    throw Error('CL confirmation email did not match the new order. Do not submit again.');
  }
  evidence.recordBusinessEvidence(info, { orderCode:publicCode, orderEmailConfirmed:true,
    senderMatched:true, confirmationSubject:true, orderInMessage:true });
}

export async function verifyClOrderProcess(browser, info) {
  const id = 'SAM-24831';
  guards.requirePaymentSubmitOptIn();
  guards.requireOptIn('ALLOW_ORDER_SUBMIT', 'Order submit');
  const auth = adminCredentials.getBackOfficeAdminCredentials();
  await withShippingCheck(browser, info, auth, async verify => {
    const started = Date.now();
    await guestCheckout(browser, info, id, undefined, async ({ orderCode, submitted, confirmed }) => {
      if (!(started <= submitted && confirmed <= Date.now()))
        throw Error('CL_ORDER_PROCESS_CURRENT_CONFIRMATION_REQUIRED_NO_RETRY');
      const finalStatus = await verify(shipping.statusWindow(orderCode, submitted, confirmed));
      evidence.recordBusinessEvidence(info, { zephyrId:id, market:'CL', environment:'S2',
        suite:'QST', store:'BASE_STORE', orderCode, createdInThisExecution:true, finalStatus });
    });
  });
}

export async function runClGuestOrder(browser, info, id, prepareTracking) {
  return guestCheckout(browser, info, id, prepareTracking);
}

async function guestCheckout(browser, info, id, prepareTracking, verifyProcessing) {
  const processing = id === 'SAM-24831' && !prepareTracking && typeof verifyProcessing === 'function' &&
    info.title?.startsWith(id + ' ') && process.env.CL_QST_ENVIRONMENT === 'S2' &&
    process.env.BACKOFFICE_ENV === 's2' && process.env.TEST_MARKET === 'CL' &&
    ['BASE_STORE', 'SMB'].includes(process.env.TEST_STORE) && process.env.TEST_SUITE === 'P1/QST';
  const receipt = id === 'SAM-24827' && !prepareTracking && info.title?.startsWith(id + ' ') &&
    process.env.CL_QST_ENVIRONMENT === 'S2' && process.env.DST_ENVIRONMENT === 'S2' &&
    process.env.DST_DIRECT_ORDER_ID === id && process.env.VALIDATE_ORDER_EMAIL === '1' &&
    process.env.TEST_SUITE === 'DST' && process.env.TEST_MARKET === 'CL' &&
    process.env.TEST_STORE === 'BASE_STORE' && process.env.DST_PRIORITY === 'P2';
  const tracking = id === 'SAM-24829' && typeof prepareTracking === 'function' &&
    process.env.DST_DIRECT_ORDER_ID === id && process.env.DST_ENVIRONMENT === 'S2';
  const opinion = id === 'SAM-24828' && !prepareTracking && process.env.CL_QST_ENVIRONMENT === 'S2' &&
    process.env.DST_DIRECT_ORDER_ID === id && process.env.DST_ENVIRONMENT === 'S2';
  const installments = id === 'SAM-24824' && !prepareTracking && process.env.CL_QST_ENVIRONMENT === 'S2';
  const homeDelivery = id === 'SAM-24817' && !prepareTracking && process.env.CL_QST_ENVIRONMENT === 'S2';
  const pickup = id === 'SAM-24818' && !prepareTracking && process.env.CL_QST_ENVIRONMENT === 'S2';
  const baseConfig = clConfig.getClQstConfig();
  const config = homeDelivery && !process.env.CL_QST_SKU && !process.env.CL_QST_PDP_URL
    ? { ...baseConfig, sku:baseConfig.paymentSku, pdpUrl:baseConfig.paymentPdpUrl }
    : baseConfig;
  if ((!tracking && !homeDelivery && !pickup && !opinion && !installments && !receipt && !processing) ||
      (verifyProcessing && !processing) ||
      config.environment !== 'S2' || config.baseUrl.href !== base ||
      config.setupUrl.href !== 'https://stg2.shop.samsung.com/getcookie.html' ||
      !/^[A-Z0-9-]+$/.test(config.sku) || config.pdpUrl.href !== base + 'p/' + config.sku ||
      info.retry || info.repeatEachIndex) {
    throw Error('BLOCKED: explicit single CL S2 guest checkout required.');
  }
  guards.requirePaymentSubmitOptIn();
  guards.requireOptIn('ALLOW_ORDER_SUBMIT', 'Order submit');
  const hold = submission.submissionHold('CL', 'S2', id);
  hold.assertClear();
  const card = installments && !process.env.CL_TEST_CARD_BRAND && !process.env.CL_TEST_CARD_NUMBER
    ? sandbox.getClTestCard({ ...process.env, CL_TEST_CARD_BRAND:'amex' })
    : sandbox.getClTestCard();
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
  try {
    const guard = policy.singleGuestSubmit(hold);
    await context.route(/\/(?:submitOrder|placeOrder|orders)(?:[/?]|$)/i, guard.route);
    const page = await context.newPage();
    page.on('response', guard.observe);
    const capture = page.screenshot.bind(page);
    page.screenshot = options => capture({
      ...safety.pilotScreenshotOptions(options, info),
      mask: [page.locator('input, iframe, [data-activestepname="CHECKOUT_STEP_PAYMENT"], .address-details'),
        ...(opinion || receipt ? [page.getByText(/[^\s@]+@[^\s@]+/), page.locator('textarea, [class*="customer-info"]')] : [])],
    });
    await verifyDstGuestIdentity(page, config, 'CL');
    const box = receipt
      ? await test.step('Verify an isolated CL test mailbox before checkout', () => prepareClReceipt(page))
      : null;
    // The CL Contact field enforces a 40-character limit after guest sign-in.
    const inbox = box ? null : 'cl-' + randomBytes(10).toString('hex');
    const guestEmail = box ? box.email : inbox + '@mailinator.com';
    const verifyTracking = tracking ? await prepareTracking({ context, page, config, inbox, guestEmail, base }) : null;
    if (tracking && typeof verifyTracking !== 'function') throw Error('CL tracking verification is required.');
    const payment = await test.step('Prepare one product, guest checkout and CL sandbox credit card', async () => {
      const prepare = pickup ? reachClPickupPayment : reachClGuestPayment;
      await prepare(page, config, async stage => {
        if (stage === 'cart') await expect(page.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
        if (homeDelivery) await verifyHomeDelivery(page, info, stage);
      }, guestEmail);
      await expect(page).toHaveURL(base + 'checkout/one?step=CHECKOUT_STEP_PAYMENT');
      if (pickup) evidence.recordBusinessEvidence(info, {
        storePickup:true, pickupStockVerified:true, deliveryTermsChecked:true, collapsedAddressValidated:true,
      });
      const method = new MarketPaymentPage(page, { market: 'CL' });
      const panelEvents = [];
      const isPanel = request => /\/paymentmodes\/cl-(?:UPPMercadoCC|mercadoCC)\/(details|submitOrder)$/.exec(new URL(request.url()).pathname)?.[1];
      const recordResponse = response => {
        const stage = isPanel(response.request());
        if (stage) panelEvents.push({ stage, httpStatus:response.status() });
      };
      const recordFailure = request => {
        const stage = isPanel(request);
        if (stage) panelEvents.push({ stage, failed:true, blockedByClient:request.failure()?.errorText?.includes('BLOCKED_BY_CLIENT') });
      };
      page.on('response', recordResponse);
      page.on('requestfailed', recordFailure);
      try {
        const option = method.creditCardOption;
        const automatic = pickup && await option.getAttribute('aria-expanded') === 'true';
        try {
          await method.selectCreditCard();
        } catch (error) {
          // CL pickup can auto-expand and fetch a quote without starting UPP.
          // The context guard has observed every submission since page creation.
          if (!automatic || !method.clUppCredit || error.name !== 'TimeoutError' ||
              await option.getAttribute('aria-expanded') !== 'true' ||
              await page.locator('iframe[name="cardNumber"], [role="alert"]:visible, .overlay-spinner:visible').count() ||
              !await guard.allowPanelReopen()) throw error;
          await option.click();
          await expect(option).toHaveAttribute('aria-expanded', 'false');
          await method.selectCreditCard();
        }
      } catch (error) {
        const frames = await page.locator('iframe[name="cardNumber"]').count();
        await info.attach('CL-guest-card-setup', { contentType:'application/json',
          body:JSON.stringify({ upp:!!method.clUppCredit, frames, panelEvents }) });
        throw error;
      } finally {
        page.off('response', recordResponse);
        page.off('requestfailed', recordFailure);
      }
      const mode = method.clUppCredit ? 'cl-UPPMercadoCC' : 'cl-mercadoCC';
      await expect(method.creditCardOption.locator('img.payment-image.' + mode)).toHaveCount(1);
      expect((await guard.verifyQuote()).mode).toBe(mode);
      await method.fillCardData(card);
      await method.validateCreditCardReady(card);
      return method;
    });
    const verifySelection = installments
      ? await test.step('Match the financed amount to the cash price and checkout total', () => chooseInstallments(page, payment, info))
      : null;
    const created = await test.step('Submit once and confirm the public order number on the CL storefront', async () => {
      await expect(page).toHaveURL(base + 'checkout/one?step=CHECKOUT_STEP_PAYMENT');
      if (verifySelection) await verifySelection();
      const result = await submitOnce(page, payment, guard, info);
      expect(result.orderCode).toMatch(/^CL\d{6}-\d{8}(?:_\d+)?$/);
      const orderCode = result.orderCode.split('_')[0];
      await expect(page).toHaveURL(isClConfirmation, { timeout: 90000 });
      const number = page.getByText(orderCode, { exact: false }).first();
      await expect(number).toBeVisible({ timeout: 30000 });
      evidence.recordBusinessEvidence(info, { market:'CL', environment:'S2', suite:tracking || opinion || receipt ? 'DST' : 'QST', store:'BASE_STORE',
        zephyrId:id, orderCode, createdInThisExecution:true });
      await info.attach('CL-confirmed-order', { body: await captureClOrderNumber(page, number), contentType:'image/png' });
      return processing ? { orderCode: result.orderCode, submitted: guard.submittedAt(), confirmed: Date.now() } : result;
    });
    // Keep the hold if any required post-order check fails. Never place a
    // second order to recover tracking or a missing control on the receipt.
    if (opinion) await verifyClGuestOpinion(page, info, created.orderCode.split('_')[0]);
    if (tracking) await verifyTracking(created);
    if (processing) await verifyProcessing(created);
    if (receipt) await test.step('Match the Samsung confirmation email to the same CL order',
      () => verifyClReceipt(box, created.orderCode, info));
    hold.confirmed(created.orderCode);
  } finally {
    await context.close();
  }
}

export async function validateClGuestHomeOrder(browser, info) {
  return runClGuestOrder(browser, info, 'SAM-24817');
}

export async function validateClGuestPickupOrder(browser, info) {
  return runClGuestOrder(browser, info, 'SAM-24818');
}
