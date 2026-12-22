const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const matcher = require('../../flows/smb/dstReceiptMatch.cjs');

const markets = {
  MX: ['SAM-25048', 'SAM-25050', 'pymesmx'],
  PE: ['SAM-25141', 'SAM-25143', 'pe_membership_vip'],
  CO: ['SAM-24956', 'SAM-24958', 'co_epp_agre'],
  CL: ['SAM-24867', 'SAM-24869', 'alianzas'],
};
const source = fs.readFileSync('flows/smb/dstEppConfirmationEmail.cjs', 'utf8');
// Run the existing Base verifier on synthetic DOM responses, without opening
// any real inbox or waiting for the provider's polling window.
const base = fs.readFileSync('flows/smb/dstOrderEmail.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replaceAll('export ', '');
const verifyOrderEmail = vm.runInNewContext(base + '\nverifyOrderEmail', { ...matcher, URL });

function fixture(market = 'MX') {
  const [id, track, program] = markets[market];
  const expectedEmail = market.toLowerCase() + '-epp-' + 'a'.repeat(20) + '@mailinator.com';
  const code = market + '000000-00000001';
  const env = { VALIDATE_ORDER_EMAIL: '1', EPP_RUN_ID: '10000000-0000-4000-8000-000000000000',
    TEST_STORE: 'EPP', TEST_SUITE: 'DST', DST_PRIORITY: 'P2', TEST_MARKET: market, DST_ENVIRONMENT: 'S2',
    ENVIRONMENT: 'S2', DST_DIRECT_ORDER_ID: id, ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' };
  const rootUrl = new URL('https://stg2.shop.samsung.com/' + market.toLowerCase() + '/multistore/' + program + '/' + program + '/');
  const config = { market, program, environment: 'S2', authSlot: 'primary', rootUrl, cartUrl: new URL('cart', rootUrl) };
  const state = { expectedEmail, code, env, track, accepted: true,
    origin: 'https://www.mailinator.com', opened: 0, closed: 0, inspected: 0, attachments: [] };
  const module = { exports: {} };
  vm.runInNewContext(source, {
    process: { env }, module, URL,
    require(name) {
      if (name === 'node:crypto') return require(name);
      if (name.endsWith('/eppOrderAttempt.cjs')) return { confirmedEppOrderForRun: () => state.record };
      if (name.endsWith('/dstEppReceipt.cjs')) return require('../../utils/dstEppReceipt.cjs');
      throw Error('Unexpected dependency');
    },
  });
  const subject = 'Customer Services Team Confirmación de tu pedido';
  const rows = {
    count: async () => 1,
    filter({ hasText }) { assert.match(subject, hasText); return rows; },
    nth: () => ({ innerText: async () => subject, click: async () => {} }),
  };
  const text = () => ({ waitFor: async () => {}, first: text });
  const mailbox = {
    url: () => state.origin + '/v4/public/inboxes.jsp',
    bringToFront: async () => {},
    getByRole: () => ({ evaluateAll: fn => fn([{ innerText: state.heading ?? 'From Subject Received' }]) }),
    locator: selector => selector === 'tr' ? rows : { count: async () => state.messages || 0 },
    getByText: text,
    frameLocator: () => ({ locator: () => ({ getByText: text }) }),
    waitForTimeout: async () => { throw Error('Synthetic polling finished'); },
  };
  class MailinatorPage {
    constructor(page, inbox) {
      this.page = page;
      this.inbox = inbox;
      this.inboxField = { inputValue: async () => state.switched ? 'different' : inbox };
    }
    async openInbox() { if (state.unavailable) throw Error(expectedEmail); }
    async refreshInbox() {}
    async readOpenMessage() {
      state.inspected++;
      return { sender: state.sender ?? 'Customer Services Team', bodyText: state.body ?? 'Pedido ' + code };
    }
  }
  const browser = { async newContext(options) {
    state.opened++;
    assert.equal(options.storageState.cookies.length + options.storageState.origins.length, 0);
    assert.equal(options.serviceWorkers, 'block');
    return { newPage: async () => mailbox, close: async () => { state.closed++; } };
  } };
  const options = {
    page: { context: () => ({ browser: () => browser }), bringToFront: async () => {} },
    identity: { settle: async () => {}, accepted: () => state.accepted },
    info: { title: id + ' @dst', attach: async (_, attachment) => state.attachments.push(attachment.body) },
    config, id, expectedEmail, MailinatorPage, verifyOrderEmail,
  };
  state.prepare = overrides => module.exports.prepareEppConfirmationEmail({ ...options, ...overrides });
  state.tracking = () => {
    env.DST_DIRECT_ORDER_ID = track;
    return module.exports.openEppQaInbox({ ...options, id: track, info: { ...options.info, title: track + ' @dst' } });
  };
  state.confirm = change => {
    state.record = { market, environment: 'S2', runId: env.EPP_RUN_ID, status: 'CONFIRMED', kind: 'card',
      orderCode: code + '_1', at: new Date().toISOString(), ...change };
  };
  return state;
}

for (const market of Object.keys(markets)) {
  test(market + ' requires the current run, native recipient and real Base matcher and publishes only sanitized proof', async () => {
    const f = fixture(market);
    const handle = await f.prepare();
    await handle.verifyCheckoutEmail(f.expectedEmail.toUpperCase());
    f.confirm();
    const result = await handle.verify(market === 'CL' || market === 'PE' ? f.code : f.record.orderCode);
    assert.equal(result.orderInMessage && result.senderMatched && result.confirmationSubject && result.recipientMatched, true);
    assert.equal(result.id, markets[market][0]);
    assert.match(result.correlation, /^[a-f0-9]{64}$/);
    assert.equal(f.inspected, 1);
    assert.equal(f.attachments.length, 1);
    assert.equal(f.attachments[0], JSON.stringify(result));
    for (const value of [f.expectedEmail.split('@')[0], f.code, f.env.EPP_RUN_ID, 'Customer Services Team']) {
      assert.equal(f.attachments[0].includes(value), false);
    }
    await assert.rejects(handle.verify(f.code), /NO_RETRY/);
    await handle.close();
    await handle.close();
    assert.equal(f.closed, 1);
  });

  test(market + ' tracking shares only verified mailbox access and the pre-submit contact check', async () => {
    const f = fixture(market);
    await assert.rejects(f.prepare({ id: f.track }), /VERIFIER_REQUIRED/);
    delete f.env.VALIDATE_ORDER_EMAIL;
    const handle = await f.tracking();
    await handle.verifyCheckoutEmail(f.expectedEmail);
    await handle.mail.verifyIdentity();
    await handle.close();
    assert.equal(f.closed, 1);
  });
}

test('Preflight rejects a non-QA recipient, wrong market, missing grants or prior order before opening any inbox', async () => {
  for (const patch of [{ expectedEmail: '' }, { expectedEmail: 'person@example.invalid' },
    { expectedEmail: 'unscoped@mailinator.com' }, { expectedEmail: fixture('PE').expectedEmail },
    { verifyOrderEmail: undefined }]) {
    const f = fixture();
    await assert.rejects(f.prepare(patch), /BLOCKED/);
    assert.equal(f.opened, 0);
  }
  for (const change of [{ accepted: false }, { record: {} }]) {
    const f = Object.assign(fixture(), change);
    await assert.rejects(f.prepare(), /BLOCKED/);
    assert.equal(f.opened, 0);
  }
  for (const key of ['VALIDATE_ORDER_EMAIL', 'ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT', 'DST_DIRECT_ORDER_ID']) {
    const f = fixture();
    delete f.env[key];
    await assert.rejects(f.prepare(), /BLOCKED/);
    assert.equal(f.opened, 0);
  }
});

test('Wrong origin, stale messages, failed inbox or a changed mailbox stop checkout and release isolated resources', async () => {
  for (const change of [{ origin: 'https://www.mailinator.com.invalid' }, { switched: true }, { messages: 1 },
    { heading: 'Loading' }, { unavailable: true }]) {
    const f = Object.assign(fixture(), change);
    await assert.rejects(f.prepare(), error =>
      error.message === 'BLOCKED: EPP_EMAIL_EMPTY_QA_INBOX_NOT_PROVEN');
    assert.equal(f.closed, 1);
  }
});

test('A skipped or failed contact check cannot be converted into a receipt', async () => {
  for (const change of [{}, { switched: true }, { messages: 1 }, { accepted: false }]) {
    const f = fixture(), handle = await f.prepare();
    Object.assign(f, change);
    await assert.rejects(handle.verifyCheckoutEmail(Object.keys(change).length ? f.expectedEmail : 'other@example.invalid'));
    await assert.rejects(handle.verifyCheckoutEmail(f.expectedEmail), /ALREADY_CHECKED_OR_CLOSED/);
    f.confirm();
    await assert.rejects(handle.verify(f.code), /NO_RETRY/);
    assert.equal(f.inspected, 0);
    await handle.close();
  }
});

test('Missing checkout and a changed run identity both fail before the verifier can inspect a message', async () => {
  for (const checked of [false, true]) {
    const f = fixture(), handle = await f.prepare();
    if (checked) await handle.verifyCheckoutEmail(f.expectedEmail);
    f.confirm();
    if (checked) f.env.EPP_RUN_ID = 'wrong-run';
    await assert.rejects(handle.verify(f.code), /NO_RETRY|DO_NOT_RESUBMIT/);
    assert.equal(f.inspected + f.attachments.length, 0);
    await handle.close();
  }
});

test('Proof rejects unconfirmed, stale, foreign or unrelated journal entries before reading any message', async () => {
  for (const change of [{ status: 'SUBMITTING' }, { runId: 'older' }, { market: 'CO' }, { environment: 'S1' },
    { kind: 'cash' }, { at: new Date(0).toISOString() }, { orderCode: 'MX000000-00000002' }]) {
    const f = fixture(), handle = await f.prepare();
    await handle.verifyCheckoutEmail(f.expectedEmail);
    f.confirm(change);
    await assert.rejects(handle.verify(f.code), /DO_NOT_RESUBMIT/);
    assert.equal(f.inspected + f.attachments.length, 0);
    await handle.close();
  }
});

test('Another suffix, sender, body or post-order mailbox switch cannot pass or disclose raw data', async () => {
  for (const change of [{ suffix: '_2' }, { sender: 'Other' }, { body: 'Wrong order' }, { switched: true }]) {
    const f = fixture(), handle = await f.prepare();
    await handle.verifyCheckoutEmail(f.expectedEmail);
    f.confirm();
    Object.assign(f, change);
    await assert.rejects(handle.verify(f.code + (change.suffix ?? '')), error =>
      error.message === 'EPP_CONFIRMATION_EMAIL_NOT_PROVEN_DO_NOT_RESUBMIT');
    assert.equal(f.attachments.length, 0);
    await handle.close();
  }
});
