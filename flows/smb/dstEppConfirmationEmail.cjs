const { createHash } = require('node:crypto');
const { assertReceiptRun } = require('../../utils/dstEppReceipt.cjs');
const attempts = require('../../utils/eppOrderAttempt.cjs');

const ids = { MX: 'SAM-25048', PE: 'SAM-25141', CO: 'SAM-24956', CL: 'SAM-24867' };
const tracking = { MX: 'SAM-25050', PE: 'SAM-25143', CO: 'SAM-24958', CL: 'SAM-24869' };
const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

function qaInbox(market, expectedEmail) {
  // FIRST must already own the synthetic checkout recipient. Never substitute
  // a mailbox, edit the profile or visit a personal/corporate inbox.
  const email = normalize(expectedEmail);
  const pattern = new RegExp('^' + market.toLowerCase() + '-(?:epp-)?[a-f0-9]{20}@mailinator\\.com$');
  if (!pattern.test(email)) {
    throw Error('BLOCKED: EPP_EMAIL_MATCHING_SYNTHETIC_FIRST_REQUIRED');
  }
  return email.split('@')[0];
}

function confirmedCode(config, runId, started, supplied) {
  const record = attempts.confirmedEppOrderForRun(config, runId);
  const pattern = new RegExp('^' + config.market + '\\d{6}-\\d{8}(?:_\\d+)?$');
  if (record?.status !== 'CONFIRMED' || record.environment !== 'S2' || record.market !== config.market ||
      record.runId !== runId || !['card', 'transfer'].includes(record.kind) ||
      !(Date.parse(record.at) >= started && Date.parse(record.at) <= Date.now()) ||
      typeof record.orderCode !== 'string' || !pattern.test(record.orderCode)) {
    throw Error('EPP_EMAIL_CURRENT_CONFIRMED_ORDER_REQUIRED_NO_RETRY');
  }
  const publicCode = record.orderCode.split('_')[0];
  if (supplied !== record.orderCode && supplied !== publicCode) {
    throw Error('EPP_EMAIL_ORDER_MISMATCH_NO_RETRY');
  }
  return publicCode;
}

// Open only after verifying FIRST and before adding any items. The checkout
// adapter owns the pending-attempt checks and the financial submit gates.
async function openEppQaInbox({ page, info, config, id, expectedEmail, identity, MailinatorPage }) {
  const { market, program } = config;
  const runId = process.env.EPP_RUN_ID;
  const assertScope = () => {
    assertReceiptRun(info, config, id, process.env);
    if (!Object.hasOwn(ids, market) || ![ids[market], tracking[market]].includes(id) ||
        config.market !== market || config.program !== program ||
        (ids[market] === id && process.env.VALIDATE_ORDER_EMAIL !== '1') ||
        process.env.EPP_RUN_ID !== runId || typeof MailinatorPage !== 'function') {
      throw Error('BLOCKED: EPP_EMAIL_DIRECT_S2_SCOPE_REQUIRED');
    }
  };
  async function requireFirst() {
    assertScope();
    try {
      await identity.settle();
      if (identity.accepted() !== true || attempts.confirmedEppOrderForRun(config, runId)) throw Error();
    } catch {
      throw Error('BLOCKED: EPP_EMAIL_VERIFIED_FIRST_AND_FRESH_RUN_REQUIRED');
    }
  }
  await requireFirst();
  const inbox = qaInbox(market, expectedEmail);
  let context, mail;
  async function close() {
    const owned = context;
    context = undefined;
    try { await owned?.close(); } catch { throw Error('EPP_QA_INBOX_CLOSE_FAILED'); }
  }
  async function verifyEmpty() {
    await mail.verifyIdentity();
    await mail.refreshInbox();
    await mail.verifyIdentity();
    const empty = await mail.page.getByRole('row').evaluateAll(rows =>
      rows.length === 1 && /^From\s+Subject\s+Received$/i.test(rows[0].innerText.trim()));
    if (!empty || await mail.page.locator('tbody tr[data-id]').count()) throw Error('EPP_EMAIL_NOT_EMPTY');
  }
  try {
    // Public mailbox traffic must not share EPP storage or trace the checkout.
    context = await page.context().browser().newContext({
      storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
    });
    const mailbox = await context.newPage();
    mail = new MailinatorPage(mailbox, inbox);
    if (typeof mail.readOpenMessage !== 'function') throw Error('EPP_EMAIL_READ_UNAVAILABLE');
    mail.verifyIdentity = async () => {
      if (mail.page !== mailbox || mail.inbox !== inbox ||
          new URL(mailbox.url()).origin !== 'https://www.mailinator.com' ||
          await mail.inboxField.inputValue() !== inbox) throw Error('EPP_EMAIL_INBOX_CHANGED');
    };
    await mail.openInbox();
    await verifyEmpty();
    await page.bringToFront();
  } catch {
    await close().catch(() => {});
    throw Error('BLOCKED: EPP_EMAIL_EMPTY_QA_INBOX_NOT_PROVEN');
  }
  let checked = false;
  async function verifyCheckoutEmail(checkoutEmail) {
    if (checked || !context) throw Error('BLOCKED: EPP_EMAIL_CHECKOUT_ALREADY_CHECKED_OR_CLOSED');
    checked = true;
    if (normalize(expectedEmail) !== normalize(checkoutEmail)) {
      throw Error('BLOCKED: EPP_EMAIL_NATIVE_CHECKOUT_MATCH_REQUIRED');
    }
    await requireFirst();
    try {
      await verifyEmpty();
      await page.bringToFront();
    } catch {
      throw Error('BLOCKED: EPP_EMAIL_PREFLIGHT_NO_LONGER_VALID');
    }
  }
  return { mail, close, verifyCheckoutEmail };
}

async function prepareEppConfirmationEmail(options) {
  const { info, config, id, verifyOrderEmail } = options;
  const { market, program } = config;
  if (ids[market] !== id || typeof verifyOrderEmail !== 'function') throw Error('BLOCKED: EPP_EMAIL_VERIFIER_REQUIRED');
  const runId = process.env.EPP_RUN_ID;
  const mailbox = await openEppQaInbox(options);
  const { mail } = mailbox;
  const inbox = mail.inbox;
  let started, finished = false;

  async function verifyCheckoutEmail(email) {
    started = undefined;
    if (finished) throw Error('EPP_EMAIL_ALREADY_USED_OR_CLOSED_NO_RETRY');
    await mailbox.verifyCheckoutEmail(email);
    started = Date.now();
  }

  async function verify(orderCode) {
    if (finished || !started) throw Error('EPP_EMAIL_CHECKOUT_NOT_PROVEN_OR_CLOSED_NO_RETRY');
    finished = true;
    try {
      assertReceiptRun(info, config, id, process.env);
      if (process.env.EPP_RUN_ID !== runId || process.env.VALIDATE_ORDER_EMAIL !== '1' ||
          config.market !== market || config.program !== program) throw Error('EPP_EMAIL_SCOPE_CHANGED');
      const order = confirmedCode(config, runId, started, orderCode);
      await mail.verifyIdentity();
      const result = await verifyOrderEmail(mail, order);
      if (result?.senderMatched !== true || result.confirmationSubject !== true || result.orderInMessage !== true) {
        throw Error('EPP_EMAIL_UNPROVEN');
      }
      // The high-entropy execution ID binds this proof to the same journal.
      // Never serialize the order, mailbox address, message or raw verifier result.
      const correlation = createHash('sha256')
        .update(JSON.stringify([id, market, 'S2', program, runId, order, inbox])).digest('hex');
      const proof = { id, market, store: 'EPP', environment: 'S2', correlation,
        senderMatched: true, confirmationSubject: true, orderInMessage: true, recipientMatched: true };
      await info.attach('EPP confirmation email correlation', {
        body: JSON.stringify(proof), contentType: 'application/json',
      });
      return proof;
    } catch {
      throw Error('EPP_CONFIRMATION_EMAIL_NOT_PROVEN_DO_NOT_RESUBMIT');
    }
  }

  async function close() {
    finished = true;
    await mailbox.close();
  }
  return { verifyCheckoutEmail, verify, close };
}

module.exports = { prepareEppConfirmationEmail, openEppQaInbox };
