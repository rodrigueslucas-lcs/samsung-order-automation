const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { plan } = require('../../utils/samRunner.cjs');
const { getEppConfig } = require('../../config/markets/epp');
const { debitQuote } = require('../../utils/coDebit.cjs');
const receipt = require('../../flows/co/dstEppReceipt.cjs');

const id = 'SAM-24954';
const grants = { ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' };
const blank = { confirmedEppOrderForRun: () => null, pendingEppOrderAttempt: () => null };
const testInfo = { title: id + ' @dst', retry: 0, repeatEachIndex: 0 };
const code = 'CO000000-00000001';
const approved = () => plan(['sam', id, '--env=S2'], grants).env;

test('Only an individual S2 CO EPP debit with both grants, FIRST and a clean journal can run', () => {
  const env = approved(), cfg = getEppConfig('CO', env);
  receipt.requireCoReceipt(testInfo, cfg, id, env, blank);
  for (const change of [{ ALLOW_ORDER_SUBMIT: '0' }, { ALLOW_PAYMENT_SUBMIT: '0' }, { TEST_STORE: 'BASE_STORE' },
    { DST_DIRECT_ORDER_ID: 'SAM-24955' }, { EPP_RESUME_PENDING_ORDER: '1' }, { EPP_RUN_ID: '' }]) {
    assert.throws(() => receipt.requireCoReceipt(testInfo, cfg, id, { ...env, ...change }, blank));
  }
  for (const change of [{ authSlot: 'second' }, { environment: 'S1' }, { apiSite: 'co' }]) {
    assert.throws(() => receipt.requireCoReceipt(testInfo, { ...cfg, ...change }, id, env, blank));
  }
  assert.throws(() => receipt.requireCoReceipt({ ...testInfo, retry: 1 }, cfg, id, env, blank));
  for (const kind of ['card', 'cash']) {
    assert.throws(() => receipt.requireCoReceipt(testInfo, cfg, id, env, {
      ...blank, pendingEppOrderAttempt: (_, key) => key === kind ? {} : null,
    }), /EXISTING_OR_PENDING/);
  }
  const list = plan(['sam', id, '--env=S2', '--list'], grants).env;
  assert.notEqual(list.DST_DIRECT_ORDER_ID, id);
  assert.notEqual(list.ALLOW_PAYMENT_SUBMIT, '1');
});

test('CO EPP accepts the observed totalItems shape and rejects missing or conflicting cart counts', () => {
  receipt.assertEmptyCart({ entries: [], totalItems: 0 });
  for (const cart of [{ entries: [] }, { entries: [], totalItems: 1 }, { entries: [], totalItems: 0, totalUnitCount: 1 },
    { entries: [{ quantity: 1 }], totalItems: 0 }]) assert.throws(() => receipt.assertEmptyCart(cart));
});

function simulate({ type = 'debit_card', missing = false, ambiguous = false } = {}) {
  const events = [], attachments = [];
  const env = approved(), cfg = getEppConfig('CO', env);
  const info = { ...testInfo, attachments, async attach(name, data) { attachments.push({ name, ...data }); } };
  const mock = new Proxy({}, { get: () => 'mock' });
  const page = {
    url: () => cfg.rootUrl.href + 'orderConfirmation;orderCode=' + code,
    frameLocator: () => ({ locator: () => ({ evaluate: async () => 'secure-fields.mercadopago.com' }) }),
    getByRole: () => ({ filter: () => ({ count: async () => 0 }), isEnabled: async () => false }),
    getByText: () => ({ first: () => ({}) }),
    waitForResponse: async match => {
      const valid = await match({
        request: () => ({ method: () => 'GET' }), status: () => 200,
        url: () => 'https://api.mercadopago.com/v1/payment_methods/installments',
        json: async () => [{ payment_type_id: type }],
      });
      if (!valid) throw Error('No debit classification');
    },
  };
  class MarketPaymentPage {
    constructor(page) { this.page = page; }
    async selectCreditCard() {}
    async fillCardData(value) { assert.equal(value, mock); await this.selectInstallments(); }
    async validateCreditCardReady() {}
    async placeOrderAndCapture() {
      events.push('submit');
      if (ambiguous) throw Error('uncertain response');
      return { orderCode: code };
    }
  }
  const load = file => fs.readFileSync(file, 'utf8').replace(/^import .*;\r?\n/gm, '');
  const expect = value => ({
    toBeVisible: async () => {},
    toHaveURL: async pattern => assert.match(value.url(), pattern),
  });
  const CoDebitPayment = vm.runInNewContext(load('flows/co/debitPayment.js').replace('export default class', 'class') +
    '\nCoDebitPayment;', { MarketPaymentPage, expect, URL, debit: { debitQuote } });
  const submit = vm.runInNewContext(load('flows/eppMxCardPayment.js').replace(/export async function/g, 'async function') +
    '\nsubmitCoEppCard;', {
    URL, process: { env }, expect, test: { info: () => info }, CoDebitPayment, MarketPaymentPage,
    guards: { requirePaymentSubmitOptIn() { events.push('opt-in'); } },
    assertions: { assertStoreRoute() {} },
    coReceipt: { requireCoReceipt: (i, c, sam) => receipt.requireCoReceipt(i, c, sam, env, blank) },
    coTestCard: { getCoTestCard() { throw Error('Unexpected credit fallback'); } },
    coDebit: { loadDebitFixture() { if (missing) throw Error('Missing debit'); return mock; } },
    attemptModule: { beginEppOrderAttempt(_, kind) {
      assert.equal(kind, 'card');
      events.push('journal');
      return { observe: () => events.push('observed'), confirm: () => events.push('confirmed') };
    } },
  });
  return { events, info, run: () => submit(page, cfg, async () => {}, null) };
}

test('CO EPP requires provider debit proof before any journal or submission, and never falls back', async () => {
  for (const change of [{ type: 'credit_card' }, { type: 'unknown' }, { missing: true }]) {
    const scenario = simulate(change);
    await assert.rejects(scenario.run(), /EPP_CARD_ENTRY_NOT_READY|Missing debit/);
    assert.deepEqual(scenario.events, ['opt-in']);
  }
  const scenario = simulate({ ambiguous: true });
  await assert.rejects(scenario.run(), /EPP_SINGLE_SUBMIT_UNCONFIRMED/);
  assert.deepEqual(scenario.events, ['opt-in', 'journal', 'submit']);
});

test('CO debit needs both the provider proof and a new confirmed receipt in this execution', async () => {
  const { run, events, info } = simulate();
  assert.equal((await run()).reason, 'CONFIRMED_CAUSAL_ORDER');
  assert.deepEqual(events, ['opt-in', 'journal', 'submit', 'observed', 'confirmed']);
  const started = Date.now();
  const record = { market: 'CO', environment: 'S2', runId: 'current', kind: 'card',
    orderCode: code, status: 'CONFIRMED', at: new Date(started).toISOString() };
  const read = (data, change) => receipt.confirmedDebitReceipt({}, data, 'current', started,
    { confirmedEppOrderForRun: () => ({ ...record, ...change }) });
  assert.equal(read(info), code);
  assert.throws(() => read({ attachments: [] }));
  assert.throws(() => read({ attachments: [{ ...info.attachments[0], body: '{}' }] }));
  for (const change of [{ status: 'SUBMITTING' }, { runId: 'old' }, { kind: 'cash' },
    { at: new Date(started - 1).toISOString() }]) assert.throws(() => read(info, change));
});
