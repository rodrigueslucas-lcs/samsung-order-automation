import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import clConfig from '../../config/markets/cl';
import MailinatorPage from '../../pages/MailinatorPage';
import GuestOrderTrackingPage from '../../pages/GuestOrderTrackingPage';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import evidence from '../../reporting/evidence/evidenceContext';
import sandbox from '../../utils/clTestCard.cjs';
import guards from '../../utils/destructiveGuards';
import submission from '../../utils/qstSubmissionHold.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';
import safety from '../smb/dstPilotSafety';
import { reachClGuestPayment } from './qstGuestDesktop';
import policy from './dstGuestSubmit.cjs';

const id = 'SAM-24829';
const base = 'https://stg2.shop.samsung.com/cl/';

async function submitOnce(page, payment, guard, info) {
  let receipt;
  const observe = response => {
    if (receipt || !guard.matchesSubmit(response)) return;
    receipt = response.json().catch(() => null).then(async body => {
      const businessCode = /^\d{3}$/.test(String(body?.code)) ? String(body.code) : undefined;
      await info.attach('CL-guest-submit-response', {
        body: JSON.stringify({ method:'POST', endpoint:'cl-mercadoCC/submitOrder',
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

export async function trackNewClGuestOrder(browser, info) {
  const config = clConfig.getClQstConfig();
  if (process.env.DST_DIRECT_ORDER_ID !== id || process.env.DST_ENVIRONMENT !== 'S2' ||
      config.environment !== 'S2' || config.baseUrl.href !== base ||
      config.setupUrl.href !== 'https://stg2.shop.samsung.com/getcookie.html' ||
      !/^[A-Z0-9-]+$/.test(config.sku) || config.pdpUrl.href !== base + 'p/' + config.sku ||
      info.retry || info.repeatEachIndex) {
    throw Error('BLOCKED: SAM-24829 needs a single explicit CL S2 run with both submit flags.');
  }
  guards.requirePaymentSubmitOptIn();
  guards.requireOptIn('ALLOW_ORDER_SUBMIT', 'Order submit');
  const hold = submission.submissionHold('CL', 'S2', id);
  hold.assertClear();
  const card = sandbox.getClTestCard();
  // The CL Contact field enforces a 40-character limit after guest sign-in.
  const inbox = 'cl-' + randomBytes(10).toString('hex');
  const guestEmail = inbox + '@mailinator.com';
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
  try {
    const guard = policy.singleGuestSubmit(hold);
    await context.route(/\/(?:submitOrder|placeOrder|orders)(?:[/?]|$)/i, guard.route);
    const page = await context.newPage();
    page.on('response', guard.observe);
    const capture = page.screenshot.bind(page);
    page.screenshot = options => capture({
      ...safety.pilotScreenshotOptions(options, info),
      mask: [page.locator('input, iframe, [data-activestepname="CHECKOUT_STEP_PAYMENT"], .address-details')],
    });
    const mailPage = await context.newPage();
    const mail = new MailinatorPage(mailPage, inbox);
    const tracking = new GuestOrderTrackingPage(page, {
      market: 'cl', environment: 'S2', currencyPattern: /\$\s*[\d,.]+/, productPattern: new RegExp(config.sku, 'i'),
    });
    const openTracking = async (target, form) => {
      await target.goto(base + 'mypage/orders', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await expect(target).toHaveURL(base + 'mypage/orders');
      await form.validateGuestTrackingForm();
    };
    await test.step('Verify a fresh guest, the S2 tracking form and the unique test inbox before checkout', async () => {
      await verifyDstGuestIdentity(page, config, 'CL');
      const probe = await context.newPage();
      await openTracking(probe, new GuestOrderTrackingPage(probe, { market: 'cl', environment: 'S2' }));
      await probe.close();
      await mail.openInbox();
      await expect(await mail.inboxRows()).toHaveCount(0);
      await expect(mailPage.locator('tbody tr[data-id]')).toHaveCount(0);
      await page.bringToFront();
    });
    const payment = await test.step('Prepare one product, guest checkout and CL sandbox credit card', async () => {
      await reachClGuestPayment(page, config, async stage => {
        if (stage === 'cart') await expect(page.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
      }, guestEmail);
      await expect(page).toHaveURL(base + 'checkout/one?step=CHECKOUT_STEP_PAYMENT');
      const method = new MarketPaymentPage(page, { market: 'CL' });
      await method.selectCreditCard();
      await expect(method.creditCardOption.locator('img.payment-image.cl-mercadoCC')).toHaveCount(1);
      await guard.verifyQuote();
      await method.fillCardData(card);
      await method.validateCreditCardReady(card);
      return method;
    });
    const created = await test.step('Submit once and confirm the public order number on the CL storefront', async () => {
      await expect(page).toHaveURL(base + 'checkout/one?step=CHECKOUT_STEP_PAYMENT');
      const result = await submitOnce(page, payment, guard, info);
      expect(result.orderCode).toMatch(/^CL\d{6}-\d{8}(?:_\d+)?$/);
      const orderCode = result.orderCode.split('_')[0];
      await expect(page).toHaveURL(url => url.href.startsWith(base) &&
        /confirmation|confirmacion|checkout\/order|success/i.test(url.pathname), { timeout: 90000 });
      const number = page.getByText(orderCode, { exact: false }).first();
      await expect(number).toBeVisible({ timeout: 30000 });
      evidence.recordBusinessEvidence(info, { market:'CL', environment:'S2', suite:'DST', store:'BASE_STORE',
        zephyrId:id, orderCode, createdInThisExecution:true });
      await info.attach('CL-confirmed-order', { body: await number.screenshot(), contentType:'image/png' });
      return result;
    });
    // Leave the hold intact if tracking fails after the irreversible action.
    await test.step('Find this exact order using its email and a newly requested Samsung verification code', async () => {
      const order = created.orderCode.split('_')[0];
      await openTracking(page, tracking);
      const baselineMessageIds = await mail.snapshotMessageIds();
      const baselineOtpCodes = await mail.snapshotOtpCodes();
      await tracking.requestVerificationCode(order, guestEmail, { maxAttempts: 3 });
      await mailPage.bringToFront();
      const message = await mail.waitForOtpEmail({ baselineMessageIds, baselineOtpCodes, timeoutMs: 180000 })
        .catch(() => { throw Error('CL guest order confirmed but no fresh Samsung verification email was validated. Do not resubmit.'); });
      await page.bringToFront();
      await tracking.submitVerificationCode(message.otp, order);
      const result = await tracking.validateTrackedOrder(order);
      expect(result.status).toBeTruthy();
      expect(result.hasOrderSummary).toBe(true);
      expect(result.hasProduct).toBe(true);
      evidence.recordBusinessEvidence(info, { orderCode:order, trackingStatus:result.status, trackedInThisExecution:true });
    });
    hold.confirmed(created.orderCode);
  } finally {
    await context.close();
  }
}
