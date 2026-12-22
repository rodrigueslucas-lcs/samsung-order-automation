import { expect } from '@playwright/test';
import GuestOrderTrackingPage from '../../pages/GuestOrderTrackingPage';
import MailinatorPage from '../../pages/MailinatorPage';
import receipt from '../../utils/dstEppReceipt.cjs';
import attempts from '../../utils/eppOrderAttempt.cjs';
import tracking from '../../utils/dstEppTrackOrder.cjs';
import inbox from './dstEppConfirmationEmail.cjs';

const currency = {
  MX: /\$\s*[\d,.]+/, CL: /\$\s*[\d,.]+/, CO: /\$\s*[\d,.]+/, PE: /S\/\s*[\d,.]+/,
};

// The existing Base Store page object provides the form and the order card.
// EPP has a different OCC site and must not expose screenshots of the order.
class ProgrammeTracking extends GuestOrderTrackingPage {
  async screenshot() {}
}

async function requireBlankForm(page, form, scope, guard) {
  if (page.url() !== scope.orders) throw Error('EPP_TRACK_FORM_LEFT_PROGRAMME');
  await form.validateGuestTrackingForm();
  await expect(form.sendCodeButton).toBeVisible();
  for (const field of [form.orderNumber, form.email, form.verificationCode]) {
    if (await field.inputValue() !== '') throw Error('EPP_TRACK_EMPTY_FORM_REQUIRED');
  }
  if (page.url() !== scope.orders) throw Error('EPP_TRACK_FORM_LEFT_PROGRAMME');
  guard.ready();
}

// Keep the synthetic contact and one-time code out of Playwright action titles.
async function inputPrivate(locator, value) {
  await expect(locator).toBeEditable();
  await locator.evaluate((input, text) => {
    input.focus();
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.blur();
  }, value);
  if (await locator.inputValue() !== value) throw Error('EPP_TRACK_INPUT_MISMATCH');
}

async function submitLookup(page, scope, guard, button, action) {
  await expect(button).toBeEnabled({ timeout: 30000 });
  if (page.url() !== scope.orders) throw Error('EPP_TRACK_FORM_LEFT_PROGRAMME');
  guard.arm(action);
  const [response] = await Promise.all([
    page.waitForResponse(guard.matches, { timeout: 30000 }),
    button.click(),
  ]);
  guard.accepted(response);
}

async function track(page, form, scope, guard, mail, order) {
  await requireBlankForm(page, form, scope, guard);
  await mail.verifyIdentity();
  await mail.refreshInbox();
  await mail.verifyIdentity();
  // A confirmation email may have arrived since the empty-inbox preflight.
  // An existing OTP makes this lookup ambiguous. Do not consume it or resend.
  if (await (await mail.inboxRows()).count()) throw Error('EPP_TRACK_PRIOR_OTP_NO_RETRY');
  const baselineMessageIds = await mail.snapshotMessageIds();
  await page.bringToFront();
  await inputPrivate(form.orderNumber, order);
  await inputPrivate(form.email, mail.inbox + '@mailinator.com');
  await submitLookup(page, scope, guard, form.sendCodeButton, 'sendOrderOtp');
  await mail.page.bringToFront();
  await mail.verifyIdentity();
  const message = await mail.waitForOtpEmail({ baselineMessageIds, timeoutMs: 180000, intervalMs: 3000 });
  if (new URL(mail.page.url()).origin !== 'https://www.mailinator.com' || !/^\d{6}$/.test(message.otp) ||
      !/Customer Services Team|customerservice@shopmail\.samsung\.com/i.test(message.sender)) {
    throw Error('EPP_TRACK_NEW_SAMSUNG_OTP_REQUIRED');
  }
  // waitForOtpEmail leaves the message open; the inbox field exists on the list.
  await mail.refreshInbox();
  await mail.verifyIdentity();
  await page.bringToFront();
  await inputPrivate(form.verificationCode, message.otp);
  await submitLookup(page, scope, guard, form.searchButton, 'trackOrderAuthenticate');
  const exact = page.getByRole('main').getByText(tracking.exactOrder(order)).filter({ visible: true }).first();
  await expect(exact).toBeVisible({ timeout: 60000 });
  const result = await form.validateTrackedOrder(order);
  await expect(exact).toBeVisible();
  if (!page.url().startsWith(scope.root + 'mypage/') || !result.status?.trim() ||
      !result.hasProduct || !result.hasOrderSummary) throw Error('EPP_TRACK_ORDER_DETAILS_UNPROVEN');
  guard.ready();
}

// Prepare after the registered FIRST server proof, before adding any product.
// The caller owns the checkout, confirms its native email before submission,
// and passes the newly confirmed journal record. Always close in finally.
export async function prepareEppTrackOrder({ page, info, config, id, expectedEmail, identity }) {
  const scope = tracking.routeFor(config, id);
  const runId = process.env.EPP_RUN_ID;
  const guard = tracking.lookupGuard(scope);
  let context, mailbox, lookup, form, started;
  let phase = 'preflight';
  const assertScope = () => {
    receipt.assertReceiptRun(info, config, id);
    const active = tracking.routeFor(config, id);
    if (runId !== process.env.EPP_RUN_ID || active.root !== scope.root || active.sku !== scope.sku) {
      throw Error('EPP_TRACK_SCOPE_CHANGED');
    }
  };
  async function close() {
    phase = 'closed';
    const owned = context;
    context = undefined;
    try { await owned?.close(); } finally { await mailbox?.close(); }
  }
  assertScope();
  try {
    mailbox = await inbox.openEppQaInbox({ page, info, config, id, expectedEmail, identity, MailinatorPage });
    // Do not log out of FIRST. A programme without an independent public
    // order lookup blocks before checkout, never fall back to the Base Store.
    context = await page.context().browser().newContext({
      storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
    });
    lookup = await context.newPage();
    await context.route('**/*', route => {
      const request = route.request();
      const top = request.isNavigationRequest() && request.frame() === lookup.mainFrame();
      return guard.allow(request, top) ? route.fallback() : route.abort('blockedbyclient');
    });
    const access = await lookup.goto(tracking.bootstrap, { waitUntil: 'domcontentloaded' });
    if (!access?.ok()) throw Error('EPP_TRACK_BOOTSTRAP_FAILED');
    await expect(lookup.getByText(/You can access pages now/i)).toBeVisible({ timeout: 30000 });
    const response = await lookup.goto(scope.orders, { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (!response?.ok()) throw Error('EPP_TRACK_FORM_RESPONSE_REQUIRED');
    form = new ProgrammeTracking(lookup, {
      market: scope.market.toLowerCase(), environment: 'S2', currencyPattern: currency[scope.market],
      productPattern: new RegExp('(?:^|[^A-Z0-9/-])' + scope.sku + '(?=$|[^A-Z0-9/-])', 'i'),
    });
    await requireBlankForm(lookup, form, scope, guard);
    await page.bringToFront();
    phase = 'contact';
  } catch (error) {
    await close();
    if (!mailbox) throw error;
    throw Error('BLOCKED: EPP_TRACK_PROGRAMME_ORDER_EMAIL_OTP_FORM_REQUIRED_BEFORE_CART');
  }
  async function verifyCheckoutEmail(checkoutEmail) {
    assertScope();
    if (phase !== 'contact') throw Error('BLOCKED: EPP_TRACK_ONE_CHECKOUT_REQUIRED');
    phase = 'checking';
    await mailbox.verifyCheckoutEmail(checkoutEmail);
    await requireBlankForm(lookup, form, scope, guard).catch(() => {
      throw Error('BLOCKED: EPP_TRACK_FORM_UNAVAILABLE_BEFORE_SUBMIT');
    });
    started = Date.now();
    phase = 'receipt';
  }
  async function verify(record) {
    if (phase !== 'receipt') throw Error('EPP_TRACK_ONE_CONFIRMED_RECEIPT_REQUIRED_NO_RETRY');
    phase = 'consumed';
    assertScope();
    const order = tracking.confirmedOrder(scope, runId, started,
      attempts.confirmedEppOrderForRun(config, runId), record);
    try {
      await track(lookup, form, scope, guard, mailbox.mail, order);
    } catch {
      throw Error('EPP_TRACK_CONFIRMED_ORDER_LOOKUP_FAILED_DO_NOT_RESUBMIT');
    }
    const proof = { trackedInThisExecution: true, emailAndOrderMatched: true, statusVisible: true,
      productMatched: true, summaryVisible: true, programme: scope.program };
    await info.attach('EPP tracking by checkout email and new order', {
      body: JSON.stringify(proof), contentType: 'application/json',
    });
    return proof;
  }
  return { verifyCheckoutEmail, verify, close };
}
