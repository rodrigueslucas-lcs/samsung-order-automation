import { isFollowup } from '../../utils/dstEppReceipt.cjs';
import { expect } from '@playwright/test';
import { dstEppConfiguration } from '../smb/dstEppContext';
import { readPreviousEppOrders, verifyEppOrderHistory } from '../smb/dstEppHistory';
import { openEppStore, addConfiguredEppProduct } from '../eppStorefront';
import { completeClEppCheckout } from '../eppClCheckout';
import { prepareClEppHomeDelivery } from './dstEppDelivery';
import { prepareClEppPickup } from './dstEppPickup';
import { submitClEppCard } from '../eppMxCardPayment';
import paymentCart from './paymentCart.cjs';
import admission from '../../utils/dstEppReceipt.cjs';
import receipt from '../../utils/clDstEppReceipt.cjs';
import attempts from '../../utils/eppOrderAttempt.cjs';
import server from '../../utils/eppServerProof.cjs';
import session from '../../utils/eppSession.cjs';
import assertions from '../../utils/eppBusinessAssertions.cjs';
import causal from '../../utils/eppCausalOrderReadback.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

async function observeCart(page, config, target) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return r.request().method() === 'GET' && url.origin + url.pathname === target;
    }, { timeout: 60000 }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' }),
  ]);
  if (response.status() !== 200) throw Error('BLOCKED: CL_EPP_CART_NOT_READABLE');
  return response;
}

async function readCurrentCart(page, observed) {
  try {
    const response = await page.context().request.fetch(observed.request(), {
      method: 'GET', maxRedirects: 0, timeout: 30000,
    });
    if (response.status() === 200) return await response.json();
  } catch {
    // Do not surface request headers from a failed authenticated read.
  }
  throw Error('BLOCKED: CL_EPP_CART_NOT_READABLE');
}

export async function runClEppReceipt(page, info, id, beforePayment) {
  if (isFollowup(id) && typeof beforePayment !== 'function') throw Error('EPP_CHECKOUT_CONTACT_CHECK_REQUIRED');
  if (!['SAM-24838', 'SAM-24859', 'SAM-24861', 'SAM-24868', 'SAM-24870', 'SAM-24867', 'SAM-24869'].includes(id)) throw Error('CL_EPP_RECEIPT_SCOPE_REQUIRED');
  const config = dstEppConfiguration('CL');
  admission.assertReceiptRun(info, config, id);
  const runId = process.env.EPP_RUN_ID;
  if (attempts.pendingEppOrderAttempt(config, 'card') || attempts.pendingEppOrderAttempt(config, 'transfer') ||
      attempts.confirmedEppOrderForRun(config, runId)) {
    throw Error('BLOCKED: CL_EPP_RECEIPT_RECONCILIATION_REQUIRED');
  }
  if (!config.sku || !config.pdpUrl) throw Error('BLOCKED: CL_EPP_PRODUCT_REQUIRED');
  const target = paymentCart.validateClPaymentCartTarget({ ...config, storefront: config });
  const identity = server.watchEppServerProof(page.context(), config, {
    expectedEmail: session.getPrimaryEppCredentials(config).email,
  });
  const requireIdentity = async () => {
    await identity.settle();
    if (!identity.accepted()) throw Error('BLOCKED: CL_EPP_PRIMARY_ACCOUNT_REQUIRED');
  };
  try {
    await openEppStore(page, { ...config, entryUrl: config.pdpUrl }, { identityProof: identity });
    await requireIdentity();
    const previous = id === 'SAM-24838' ? await readPreviousEppOrders(page, config, info) : null;
    // Do not invoke the QST cart cleanup or normalize a second shopper's quantity.
    const initial = await observeCart(page, config, target);
    const code = receipt.assertCart(await initial.json());
    const cart = await addConfiguredEppProduct(page, config, {
      resetMxCart: false, normalizeQuantity: false, currencyPattern: /\$\s*[\d.,]+/,
    });
    await cart.validateProductInCart();
    const added = await observeCart(page, config, target);
    const cartCode = receipt.assertCart(await added.json(), config.sku, code);
    const reader = await causal.createEppReadbackFromCartResponse(page, config, added);
    await cart.proceedToAuthenticatedCheckout();
    // Capture only the isolated receipt CTA, never customer or payment fields.
    const capture = async () => {};
    const home = id === 'SAM-24859';
    const pickup = id === 'SAM-24861';
    let validateDelivery;
    if (home || pickup) {
      const prepare = pickup ? prepareClEppPickup : prepareClEppHomeDelivery;
      validateDelivery = await prepare(page, config, info);
      validateDelivery(await readCurrentCart(page, added));
    } else {
      const blocker = await completeClEppCheckout(page, config, capture);
      if (blocker) throw Error('BLOCKED: ' + blocker.reason);
    }
    assertions.assertStoreRoute(page.url(), config, /^checkout\//);
    await expect(page).toHaveURL(url => url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
    const started = Date.now();
    if (beforePayment) await beforePayment();
    const result = await submitClEppCard(page, config, capture, {
      async beforeSubmit() {
        const baseline = await reader.beforeSubmit();
        await requireIdentity();
        const current = await readCurrentCart(page, added);
        receipt.assertCart(current, config.sku, cartCode);
        if (validateDelivery) validateDelivery(current);
        return baseline;
      },
      afterSubmit: baseline => reader.afterSubmit(baseline),
    });
    if (result?.status === 'BLOCKED') throw Error('BLOCKED: ' + result.reason);
    const record = attempts.confirmedEppOrderForRun(config, runId);
    const orderCode = receipt.confirmedOrder(result, record, runId, started);
    assertions.assertStoreRoute(page.url(), config, /^orderConfirmation/);
    await expect(page.getByText(orderCode, { exact: true }).first()).toBeVisible();
    const checks = {};
    if (previous) {
      await verifyEppOrderHistory(page, config, info, previous, record.orderCode);
      Object.assign(checks, { previousOrderVisible: true, currentOrderVisible: true });
    } else if (home) {
      Object.assign(checks, { homeDelivery: true, deliveryTermsChecked: true, collapsedAddressValidated: true });
    } else if (pickup) {
      Object.assign(checks, { storePickup: true, pickupStockVerified: true, collapsedPickupValidated: true });
    } else if (id === 'SAM-24868') {
      const main = page.getByRole('main');
      const name = receipt.reviewLabel;
      const review = main.getByRole('button', { name }).or(main.getByRole('link', { name })).filter({ visible: true });
      await expect(review).toBeVisible({ timeout: 30000 });
      await info.attach('CL EPP review order', { body: await review.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
      checks.reviewOrderVisible = true;
    }
    evidence.recordBusinessEvidence(info, {
      zephyrId: id, market: 'CL', environment: 'S2', store: 'EPP', suite: 'DST',
      orderCode, createdInThisExecution: true, ...checks,
    });
  } finally {
    identity.stop();
  }
}
