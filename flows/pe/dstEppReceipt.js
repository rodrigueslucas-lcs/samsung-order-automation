import { isFollowup } from '../../utils/dstEppReceipt.cjs';
import { expect } from '@playwright/test';
import { dstEppConfiguration } from '../smb/dstEppContext';
import { readPreviousEppOrders, verifyEppOrderHistory } from '../smb/dstEppHistory';
import { openEppStore, addConfiguredEppProduct } from '../eppStorefront';
import { completePeEppCheckout } from '../eppPeCheckout';
import { verifyPeEppHomeDelivery } from './dstEppDelivery';
import { preparePeEppPickup } from './dstEppPickup';
import pickup from '../../utils/peDstEppPickup.cjs';
import { submitPeEppCard } from '../eppMxCardPayment';
import { validateExistingEppCardOrder } from '../eppCardConfirmation';
import attempts from '../../utils/eppOrderAttempt.cjs';
import receipts from '../../utils/dstEppReceipt.cjs';
import policy from '../../utils/peDstEppReceipt.cjs';
import reads from '../../utils/dstAddressContracts.cjs';
import server from '../../utils/eppServerProof.cjs';
import sessions from '../../utils/eppSession.cjs';
import causal from '../../utils/eppCausalOrderReadback.cjs';
import assertions from '../../utils/eppBusinessAssertions.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function placePeEppOrder(page, info, id, beforePayment) {
  if (isFollowup(id) && typeof beforePayment !== 'function') throw Error('EPP_CHECKOUT_CONTACT_CHECK_REQUIRED');
  if (!['SAM-25111', 'SAM-25133', 'SAM-25134', 'SAM-25142', 'SAM-25144', 'SAM-25141', 'SAM-25143'].includes(id)) throw Error('PE_EPP_RECEIPT_CASE_REQUIRED');
  const homeDelivery = id === 'SAM-25133';
  const storePickup = id === 'SAM-25134';
  const config = dstEppConfiguration('PE');
  receipts.assertReceiptRun(info, config, id);
  const runId = process.env.EPP_RUN_ID;
  if (['card', 'cash', 'transfer'].some(kind => attempts.pendingEppOrderAttempt(config, kind)) ||
      attempts.confirmedEppOrderForRun(config, runId)) {
    throw Error('BLOCKED: PE_EPP_RECEIPT_RECONCILIATION_REQUIRED');
  }
  if (!config.sku || !config.pdpUrl) throw Error('BLOCKED: PE_EPP_PRODUCT_REQUIRED');
  assertions.assertStoreRoute(config.pdpUrl, config, /^p\//);
  const cartReads = reads.watchAddressReads(page, config, { market: 'PE', store: 'EPP' });
  const identity = server.watchEppServerProof(page.context(), config, {
    expectedEmail: sessions.getPrimaryEppCredentials(config).email,
  });
  const requireIdentity = async () => {
    await identity.settle();
    if (!identity.accepted()) throw Error('BLOCKED: PE_EPP_PRIMARY_ACCOUNT_REQUIRED');
  };
  try {
    await openEppStore(page, { ...config, entryUrl: config.pdpUrl }, { identityProof: identity });
    await requireIdentity();
    const previous = id === 'SAM-25111' ? await readPreviousEppOrders(page, config, info) : null;
    await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(config.cartUrl.href);
    const initial = policy.requireEmptyCart(await cartReads.read('cart'));
    // A prior shopper's lines must never be reused or normalized for this order.
    const cart = await addConfiguredEppProduct(page, config, {
      normalizeQuantity: false, currencyPattern: /S\/\s*[\d,.]+/,
    });
    await cart.validateProductInCart();
    const [response] = await Promise.all([
      page.waitForResponse(r => {
        const url = new URL(r.url());
        return r.request().method() === 'GET' && url.origin + url.pathname === cartReads.scope.api + 'carts/current';
      }, { timeout: 60000 }),
      page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' }),
    ]);
    const reader = await causal.createEppReadbackFromCartResponse(page, config, response);
    const code = policy.requirePurchase(await cartReads.read('cart'), config.sku, initial);
    await cart.proceedToAuthenticatedCheckout();
    // Capture only the action or delivery method. The checkout includes private fields.
    const capture = async () => {};
    if (homeDelivery) {
      await verifyPeEppHomeDelivery(page, config, cartReads, info);
    } else if (storePickup) {
      await preparePeEppPickup(page, config, info);
      pickup.assertPickupCart(await cartReads.read('cart'), config.sku, code);
    } else {
      const blocker = await completePeEppCheckout(page, config, capture);
      if (blocker) throw Error('BLOCKED: ' + blocker.reason);
    }
    await expect(page).toHaveURL(url => url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
    const started = Date.now();
    if (beforePayment) await beforePayment();
    const result = await submitPeEppCard(page, config, capture, {
      async beforeSubmit() {
        const baseline = await reader.beforeSubmit();
        await requireIdentity();
        const current = await cartReads.read('cart');
        if (storePickup) {
          assertions.assertStoreRoute(page.url(), config, /^checkout\//);
          pickup.assertPickupCart(current, config.sku, code);
        } else {
          policy.requirePurchase(current, config.sku, code);
        }
        return baseline;
      },
      afterSubmit: baseline => reader.afterSubmit(baseline),
    }, validateExistingEppCardOrder);
    if (result?.status === 'BLOCKED') throw Error('BLOCKED: ' + result.reason);
    const record = attempts.confirmedEppOrderForRun(config, runId);
    const orderCode = policy.confirmedOrder(result, record, runId, started);
    assertions.assertStoreRoute(page.url(), config, /^orderConfirmation/);
    await expect(page.getByText(orderCode, { exact: true }).first()).toBeVisible();
    const proof = { zephyrId: id, market: 'PE', store: 'EPP', suite: 'DST', environment: 'S2',
      orderCode, createdInThisExecution: true };
    if (previous) {
      await verifyEppOrderHistory(page, config, info, previous, record.orderCode);
      evidence.recordBusinessEvidence(info, { ...proof, currentOrderVisible: true, previousOrderVisible: true });
      return;
    }
    if (storePickup) {
      evidence.recordBusinessEvidence(info, { ...proof, storePickup: true, collapsedPickupMatched: true });
      return;
    }
    if (homeDelivery) {
      evidence.recordBusinessEvidence(info, { ...proof, homeDeliveryVerified: true });
      return;
    }
    if (id === 'SAM-25144' || isFollowup(id)) {
      evidence.recordBusinessEvidence(info, proof);
      return;
    }
    const main = page.getByRole('main');
    const name = policy.reviewLabel;
    const review = main.getByRole('button', { name }).or(main.getByRole('link', { name })).filter({ visible: true });
    await expect(review).toBeVisible({ timeout: 30000 });
    await info.attach('PE EPP Revisar pedidos', { body: await review.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
    evidence.recordBusinessEvidence(info, { ...proof, reviewOrderVisible: true });
  } finally {
    cartReads.stop();
    identity.stop();
  }
}
