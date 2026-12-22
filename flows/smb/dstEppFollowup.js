import { dstEppConfiguration } from './dstEppContext';
import { openEppStore } from '../eppStorefront';
import { prepareEppTrackOrder } from './dstEppTrackOrder';
import { verifyOrderEmail } from './dstOrderEmail';
import MailinatorPage from '../../pages/MailinatorPage';
import email from './dstEppConfirmationEmail.cjs';
import receipts from '../../utils/dstEppReceipt.cjs';
import session from '../../utils/eppSession.cjs';
import server from '../../utils/eppServerProof.cjs';
import attempts from '../../utils/eppOrderAttempt.cjs';

// Read only the visible contact summary. Neither cart ownership nor configured
// credentials prove which address will receive this particular order.
async function checkoutRecipient(page, config) {
  const url = new URL(page.url());
  if (url.origin !== config.rootUrl.origin || !url.pathname.startsWith(config.rootUrl.pathname + 'checkout/') ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_PAYMENT') throw Error('EPP_FOLLOWUP_WRONG_CHECKOUT');
  const contact = page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"]:visible');
  await contact.waitFor({ state: 'visible', timeout: 15000 });
  const matches = (await contact.innerText()).match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || [];
  const recipients = new Set(matches.map(value => value.toLowerCase()));
  if (recipients.size !== 1) throw Error('EPP_FOLLOWUP_UNAMBIGUOUS_CONTACT_REQUIRED');
  return [...recipients][0];
}

export async function verifyEppFollowup(page, info, market, id, placeReceipt) {
  const config = dstEppConfiguration(market);
  receipts.assertReceiptRun(info, config, id);
  const entry = { id, market, store: 'EPP', kind: 'order-email' };
  const isMail = receipts.isReceipt(entry);
  if (!isMail && !receipts.isReceipt({ ...entry, kind: 'track-order' })) throw Error('EPP_FOLLOWUP_CASE_REQUIRED');
  const runId = process.env.EPP_RUN_ID;
  if (!config.pdpUrl || !config.sku) throw Error('BLOCKED: EPP_FOLLOWUP_PRODUCT_REQUIRED');
  const expectedEmail = session.getPrimaryEppCredentials(config).email;
  const identity = server.watchEppServerProof(page.context(), config, { expectedEmail });
  let handle;
  try {
    await openEppStore(page, { ...config, entryUrl: config.pdpUrl }, { identityProof: identity });
    await identity.settle();
    if (!identity.accepted()) throw Error('BLOCKED: EPP_FOLLOWUP_PRIMARY_ACCOUNT_REQUIRED');
    const prepare = isMail ? email.prepareEppConfirmationEmail : prepareEppTrackOrder;
    handle = await prepare({ page, info, config, id, expectedEmail, identity, MailinatorPage, verifyOrderEmail });
    let checked = false;
    await placeReceipt(page, info, id, async () => {
      if (checked || process.env.EPP_RUN_ID !== runId) throw Error('EPP_FOLLOWUP_REPEATED_OR_CHANGED_RUN');
      receipts.assertReceiptRun(info, config, id);
      await handle.verifyCheckoutEmail(await checkoutRecipient(page, config));
      checked = true;
    });
    const record = attempts.confirmedEppOrderForRun(config, runId);
    if (!checked || record?.status !== 'CONFIRMED' || record.runId !== runId || !record.orderCode) {
      throw Error('EPP_FOLLOWUP_CONFIRMED_RECEIPT_REQUIRED_NO_RETRY');
    }
    await handle.verify(isMail ? record.orderCode : record);
  } finally {
    identity.stop();
    await handle?.close();
  }
}
