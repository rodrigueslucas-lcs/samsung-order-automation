import { isFollowup } from '../../utils/dstEppReceipt.cjs';
import { expect } from '@playwright/test';
import { dstEppConfiguration } from '../smb/dstEppContext';
import { watchMxHomeDelivery } from './dstEppDelivery';
import { createMxEppPickupProof } from './dstEppPickup';
import { readPreviousEppOrders, verifyEppOrderHistory } from '../smb/dstEppHistory';
import { openEppStore } from '../eppStorefront';
import { runEppPaymentPrerequisiteCase } from '../eppPaymentPrerequisites';
import { validateMxEppConfirmation } from '../eppMxCardPayment';
import attempts from '../../utils/eppOrderAttempt.cjs';
import receipts from '../../utils/dstEppReceipt.cjs';
import mxCart from '../../utils/dstMxEppCart.cjs';
import server from '../../utils/eppServerProof.cjs';
import sessions from '../../utils/eppSession.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function placeMxEppReceipt(page, info, id, beforePayment) {
  if (isFollowup(id) && typeof beforePayment !== 'function') throw Error('EPP_CHECKOUT_CONTACT_CHECK_REQUIRED');
  const config = dstEppConfiguration('MX');
  receipts.assertReceiptRun(info, config, id);
  const runId = process.env.EPP_RUN_ID;
  if (attempts.pendingEppOrderAttempt(config, 'card') || attempts.confirmedEppOrderForRun(config, runId)) {
    throw Error('BLOCKED: MX_EPP_CARD_RECONCILIATION_REQUIRED');
  }
  if (!config.sku || !config.pdpUrl) throw Error('BLOCKED: MX_EPP_PRODUCT_REQUIRED');
  const identity = server.watchEppServerProof(page.context(), config, {
    expectedEmail: sessions.getPrimaryEppCredentials(config).email,
  });
  try {
    await openEppStore(page, { ...config, entryUrl: config.pdpUrl }, { identityProof: identity });
    await identity.settle();
    if (!identity.accepted()) throw Error('BLOCKED: MX_EPP_PRIMARY_ACCOUNT_REQUIRED');
  } finally {
    identity.stop();
  }

  const previous = id === 'SAM-25019' ? await readPreviousEppOrders(page, config, info) : null;
  // The QST payment adapter can clean a pre-existing cart. DST must start empty,
  // and must never delete a line added by another shopper after the readback.
  if (await mxCart.mxCartScope(page, config).existingSummary({ allowEmpty: true })) {
    throw Error('BLOCKED: DST_MX_EPP_NONEMPTY_CART_PRESERVED');
  }
  await page.context().route('**/*', route => {
    const request = route.request();
    if (request.method() === 'DELETE' && /\/carts(?:\/|$)/.test(new URL(request.url()).pathname)) {
      return route.abort('blockedbyclient');
    }
    return route.fallback();
  });
  const mxHomeProof = id === 'SAM-25040' ? watchMxHomeDelivery(page, config, info) : undefined;
  const mxPickupProof = id === 'SAM-25041' ? createMxEppPickupProof(page, config, info) : undefined;
  try {
    await runEppPaymentPrerequisiteCase(page, config, { kind: 'card', beforePayment, mxHomeProof, mxPickupProof });
    mxHomeProof?.assertComplete();
  } finally {
    mxHomeProof?.stop();
  }
  const receipt = attempts.confirmedEppOrderForRun(config, runId);
  if (receipt?.kind !== 'card' || receipt.status !== 'CONFIRMED' ||
      receipt.runId !== runId || !/^MX\d{6}-\d{8}(?:_\d+)?$/.test(receipt.orderCode)) {
    throw Error('MX_EPP_CURRENT_CARD_CONFIRMATION_MISSING');
  }
  await validateMxEppConfirmation(page, config, receipt.orderCode);
  const result = { zephyrId: id, market: 'MX', store: 'EPP', suite: 'DST', environment: 'S2', orderCode: receipt.orderCode };
  if (mxPickupProof) Object.assign(result, mxPickupProof.assertComplete());
  evidence.recordBusinessEvidence(info, result);
  await info.attach('MX EPP confirmed order', { body: JSON.stringify(result), contentType: 'application/json' });
  if (id === 'SAM-25019') {
    await verifyEppOrderHistory(page, config, info, previous, receipt.orderCode);
  }
  if (id === 'SAM-25049') {
    const name = /^(?:Revisar|Ver|Consultar) (?:mis |mi |el |los |la |las )?(?:pedidos?|[oó]rdenes|orden)$|^Review (?:the )?orders?$/i;
    const main = page.getByRole('main');
    const review = main.getByRole('button', { name }).or(main.getByRole('link', { name })).filter({ visible: true });
    await expect(review).toBeVisible({ timeout: 30000 });
    await info.attach('MX EPP review order', { body: await review.screenshot({ animations: 'disabled' }), contentType: 'image/png' });
  }
}
