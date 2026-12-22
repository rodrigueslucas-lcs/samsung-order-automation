const test = require('node:test');
const assert = require('node:assert/strict');
const trade = require('../../utils/clDstPdpTrade.cjs');

const shop = 'https://stg2.shop.samsung.com';
const cfg = {
  market: 'CL', environment: 'S2', baseUrl: new URL(shop + '/cl/'),
  cartUrl: new URL(shop + '/cl/cart'), setupUrl: new URL(shop + '/getcookie.html'),
};
const info = { title: 'SAM-24800 Add Recycle & Save (Trade-in) from BC/PDP page' };
const env = {
  TEST_MARKET: 'CL', TEST_SUITE: 'DST', TEST_STORE: 'BASE_STORE', DST_PRIORITY: 'P2',
  CL_QST_ENVIRONMENT: 'S2', ENVIRONMENT: 'S2', DST_ENVIRONMENT: 'S2', DST_DIRECT_TRADE_ID: 'SAM-24800',
  AUTH_MARKET_LEASE: 'test', AUTH_MARKET_LEASE_MARKET: 'cl', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2',
  PW_TRACE: '0', PW_VIDEO: '0', PLAYWRIGHT_NO_COPY_PROMPT: '1', ALLOW_ORDER_SUBMIT: '0',
  ALLOW_PAYMENT_SUBMIT: '0', ALLOW_REWARDS_REDEEM: '0', ALLOW_CRONJOB_RUN: '0', ALLOW_PROFILE_WRITE: '0',
  CL_QST_RECYCLE_SERIAL: 'X'.repeat(8),
};
const empty = { code: 'fixture', totalItems: 0, entries: [] };
const req = (url, method = 'POST') => ({ url: () => url, method: () => method });
const assessment = trade.commerce[0] + trade.current + '/assessment/TRADE_IN/json';
const add = trade.commerce[0] + trade.site + 'addToCart/multi/';

test('CL PDP Trade-in is direct, private, leased and requires the existing CL QA serial input', () => {
  assert.doesNotThrow(() => trade.scope(info, cfg, env));
  for (const delta of [
    { DST_DIRECT_TRADE_ID: '' }, { AUTH_MARKET_LEASE_MARKET: 'co' }, { AUTH_MARKET_LEASE: '' },
    { TEST_STORE: 'EPP' }, { CL_AUTH_SLOT: 'second' }, { CL_QST_ENVIRONMENT: 'S1' }, { TEST_SUITE: 'QST' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PROFILE_WRITE: '1' },
    { PW_TRACE: '1' }, { PW_VIDEO: '1' }, { PLAYWRIGHT_NO_COPY_PROMPT: '' }, { CI: 'true' },
    { CL_QST_RECYCLE_SERIAL: '' }, { CL_QST_RECYCLE_SERIAL: 'X'.repeat(16) },
  ]) assert.throws(() => trade.scope(info, cfg, { ...env, ...delta }), /BLOCKED/);
  assert.throws(() => trade.scope({ ...info, retry: 1 }, cfg, env), /BLOCKED/);
  assert.throws(() => trade.scope(info, { ...cfg, cartUrl: new URL(shop + '/mx/cart') }, env), /BLOCKED/);
});

test('CL preserves existing carts, blocks foreign writes and only accepts the armed native Add once', () => {
  const gate = trade.guard(cfg);
  assert.equal(gate.allow(req(trade.pdp, 'GET'), true), true);
  assert.equal(gate.allow(req('https://account.samsung.com/', 'GET'), true), false);
  assert.throws(() => gate.begin({ ...empty, entries: [{}] }), /PRESERVED/);
  assert.throws(() => gate.begin({ ...empty, hasTradeIn: true }), /PRESERVED/);
  assert.throws(() => gate.arm(), /ALREADY_ATTEMPTED/);
  assert.equal(gate.begin(empty), empty.code);
  assert.equal(gate.allow(req(assessment)), true);
  gate.arm();
  const request = req(add);
  assert.equal(gate.allow(request), true);
  assert.equal(gate.matches({ request: () => req(add) }), false);
  assert.equal(gate.matches({ request: () => request }), true);
  assert.throws(() => gate.arm(), /ALREADY_ATTEMPTED/);
  assert.equal(gate.allow(req(add)), false);
  assert.throws(() => gate.verify(), /NO_RETRY/);
  for (const url of [assessment, add, cfg.cartUrl.href, shop + '/cl/checkout/one',
    'https://backoffice.invalid/admin', add.replace('/cl/', '/co/')]) {
    assert.equal(trade.guard(cfg).allow(req(url)), false);
  }
});

test('CL buying tool accepts only the observed phone and optional case', () => {
  assert.equal(trade.allowedBundle(trade.sku), undefined);
  assert.equal(trade.allowedBundle(trade.sku + ',EF-QF741CTEGWW'), 'EF-QF741CTEGWW');
  assert.equal(trade.allowedBundle(trade.sku + ',trade-in,EF-QF741CTEGWW'), 'EF-QF741CTEGWW');
  assert.equal(trade.allowedBundle(trade.sku + ',trade-in'), undefined);
  for (const models of [trade.sku + ',trade-in,trade-in', trade.sku + ',trade-in,other', 'other', trade.sku + ',other', trade.sku + ',EF-QF741CTEGWW,other']) {
    assert.throws(() => trade.allowedBundle(models), /BUNDLE/);
  }
});

test('CL cart requires the same phone, provider, linked entry and an explicit CLP discount', () => {
  const product = { code: trade.sku };
  const service = { serviceType: 'TRADE_IN', serviceProduct: { code: 'T-DEFAULT-TRADEIN' }, quantity: 1 };
  const link = { ...service, provider: 'PRODUCT-CL', orderEntry: { product, entryNumber: 0 },
    discountAmount: { currencyIso: 'CLP', value: 0 } };
  const cart = { code: empty.code, hasTradeIn: true, totalPrice: { currencyIso: 'CLP', value: 100 },
    entries: [{ product, quantity: 1, entryNumber: 0, selectedAddedServices: [service] }], externalServiceEntries: [link] };
  const proof = trade.cartProof(cart, empty.code);
  assert.equal(proof.sku, trade.sku);
  assert.equal(proof.discount, 0);
  for (const mutate of [
    c => c.code = 'other', c => c.hasTradeIn = false, c => c.entries[0].quantity = 2,
    c => c.entries[0].selectedAddedServices = [], c => c.externalServiceEntries.push(link),
    c => c.externalServiceEntries[0].provider = 'PRODUCT-CO',
    c => c.externalServiceEntries[0].orderEntry.entryNumber = 1,
    c => c.externalServiceEntries[0].discountAmount.currencyIso = 'USD',
    c => c.externalServiceEntries[0].serviceProduct.code = 'OTHER',
  ]) {
    const changed = structuredClone(cart);
    mutate(changed);
    assert.throws(() => trade.cartProof(changed, empty.code), /CL_TRADE/);
  }
});

test('CL guest copies only the exact WMC host and leaves shared commerce sessions behind', () => {
  const host = new URL(trade.pdp).hostname;
  const cookies = [host, '.' + host, '.samsung.com', 'stg2.shop.samsung.com', 'other.' + host]
    .map(domain => ({ domain }));
  assert.deepEqual(trade.wmcCookies(cookies), cookies.slice(0, 2));
});

test('CL recommendations do not consume or authorize a cart write', () => {
  const url = trade.commerce[0] + trade.site + 'recommendation/users/current/getProductRecommendations';
  const gate = trade.guard(cfg);
  assert.equal(gate.allow(req(url)), true);
  gate.begin(empty);
  assert.equal(gate.allow(req(assessment)), true);
  assert.equal(gate.allow(req(url)), true);
  assert.equal(gate.allow(req(add)), false);
  assert.throws(() => gate.arm(), /NO_RETRY/);
  for (const request of [req(url, 'DELETE'), req(url + '/extra'), req(url.replace('/cl/', '/co/')),
    req(url.replace(trade.commerce[0], 'https://other.invalid'))]) {
    assert.equal(trade.guard(cfg).allow(request), false);
  }
});

test('CL assessment accepts one device segment only on the CL trade-in route', () => {
  const path = trade.commerce[0] + trade.site + 'model_A-1/assessment/TRADE_IN';
  const gate = trade.guard(cfg);
  gate.begin(empty);
  assert.equal(gate.allow(req(path)), true);
  assert.equal(gate.allow(req(assessment)), true);
  for (const changed of ['model/a', 'model%2fa', 'model%5ca', '']) {
    const invalid = trade.guard(cfg);
    invalid.begin(empty);
    assert.equal(invalid.allow(req(path.replace('model_A-1', changed))), false);
  }
});
