const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { getEppConfig } = require('../../config/markets/epp');
const trade = require('../../utils/coDstEppTradeIn.cjs');

const sku = 'SM-A556ELBMLTC';
const root = 'https://stg2.shop.samsung.com/co/multistore/co_epp_agre/co_epp_agre/';
const cfg = getEppConfig('CO', { ENVIRONMENT: 'S2', CO_EPP_PROGRAM: 'co_epp_agre',
  CO_EPP_QST_SKU: sku, CO_EPP_QST_PDP_URL: root + 'p/' + sku });
const info = { title: 'SAM-24937 Verify trade-in on cart page', retry: 0, repeatEachIndex: 0 };
const empty = { code: 'original', entries: [], totalItems: 0 };
const money = { value: 1950000, currencyIso: 'COP' };
const product = { entryNumber: 3, product: { code: sku }, totalPrice: money, quantity: 1,
  availableServices: [{ serviceCategory: { code: 'tradein' } }] };
const source = { ...empty, entries: [product], totalItems: 1, totalPrice: money };
const service = { serviceType: 'TRADE_IN', quantity: 1, serviceProduct: { code: 'SERVICE' } };
const linked = { ...service, orderEntry: { entryNumber: 3, product: { code: sku } } };
const after = { ...source, hasTradeIn: true, entries: [{ ...product, selectedAddedServices: [service] }],
  externalServiceEntries: [linked] };
const add = trade.current + '/carts/current/entries';
const attach = trade.current + '/carts/original/entries/3/services';
const request = (url, method = 'POST', quantity = 1, code = sku) => ({
  url: () => url, method: () => method, postDataJSON: () => ({ product: { code }, quantity }),
});

test('SAM-24937 requires direct CO EPP S2, separate leases and private device input', () => {
  const run = plan(['sam', trade.id, '--env=S2', '--headed'], {});
  assert.equal(run.cases[0].spec, 'tests/markets/co/dst/epp/trade-in.spec.js');
  for (const args of [['--env=S2', '--list'], ['--env=S1']]) {
    assert.notEqual(plan(['sam', trade.id, ...args], {}).env.DST_DIRECT_TRADE_ID, trade.id);
  }
  const env = { ...run.env, AUTH_MARKET_LEASE: 'market', EPP_LEASE_TOKEN: 'programme',
    AUTH_MARKET_LEASE_MARKET: 'co', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2', CO_TRADE_IN_IMEI: '0'.repeat(15) };
  trade.scope(cfg, info, env);
  for (const patch of [{ DST_DIRECT_TRADE_ID: 'SAM-24894' }, { TEST_STORE: 'BASE_STORE' },
    { ENVIRONMENT: 'S1' }, { AUTH_MARKET_LEASE: '' }, { EPP_LEASE_TOKEN: 'market' },
    { EPP_LEASE_TOKEN: '' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PROFILE_WRITE: '1' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { PW_TRACE: '1' }, { PW_VIDEO: '1' }, { PLAYWRIGHT_NO_COPY_PROMPT: '' },
    { DEBUG: 'pw:api' }, { CO_TRADE_IN_IMEI: '' }, { CO_TRADE_IN_IMEI: 'invalid' }]) {
    assert.throws(() => trade.scope(cfg, info, { ...env, ...patch }));
  }
  for (const patch of [{ authSlot: 'second' }, { program: 'other' }, { apiSite: 'co' },
    { cartUrl: new URL('/co/cart', root) }, { pdpUrl: new URL('/co/p/' + sku, root) }]) {
    assert.throws(() => trade.scope({ ...cfg, ...patch }, info, env));
  }
  assert.throws(() => trade.scope(cfg, { ...info, retry: 1 }, env));
});

test('A returning FIRST must match the expected account and the initial UID on every read', () => {
  const email = 'qa@example.invalid';
  assert.equal(trade.requirePrimary({ uid: 'fixture', email }, email), 'fixture');
  for (const user of [{ uid: 'anonymous', email }, { uid: 'fixture', email: 'other@example.invalid' },
    { uid: 'changed', email }, null]) {
    assert.throws(() => trade.requirePrimary(user, email, 'fixture'));
  }
  assert.throws(() => trade.requirePrimary({ uid: 'fixture' }, ''));
});

function offered() {
  const gate = trade.guard(cfg);
  const pending = gate.armProduct(empty);
  const req = request(add);
  assert.ok(gate.allow(req, false));
  assert.equal(pending.request, req);
  gate.assess(source);
  return gate;
}

test('A single CO programme cart and paid device are required before any service action', () => {
  for (const cart of [source, { ...empty, totalItems: 1 }, { ...empty, totalUnitCount: 1 }, { code: 'original', entries: [] },
    { ...empty, code: '' }, { ...empty, hasTradeIn: true }]) {
    assert.throws(() => trade.guard(cfg).armProduct(cart));
  }
  for (const patch of [{ code: 'different' }, { totalUnitCount: 3 }, { hasTradeUp: true },
    { entries: [{ ...product, quantity: 2 }] }, { entries: [{ ...product, availableServices: [] }] }]) {
    const gate = trade.guard(cfg);
    gate.armProduct(empty);
    assert.ok(gate.allow(request(add), false));
    assert.throws(() => gate.assess({ ...source, ...patch }));
    assert.throws(() => gate.armService());
  }
});

test('Suppress cross-programme, duplicate, destructive and foreign cart writes without retries', () => {
  for (const req of [request(add.replace('co_epp_agre', 'co')), request(add, 'POST', 2),
    request(add, 'POST', 1, 'OTHER'), request(trade.current + '/addresses'),
    request(trade.current + '/orders'), request(add + '/3', 'DELETE'), request(add + '/3', 'PATCH')]) {
    const gate = trade.guard(cfg);
    gate.armProduct(empty);
    assert.equal(gate.allow(req, false), false);
    assert.throws(() => gate.verify());
  }
  for (const target of [attach.replace('original', 'other'), attach.replace('/3/', '/4/'),
    attach.replace('co_epp_agre', 'co'), add]) {
    const gate = offered();
    gate.armService();
    assert.equal(gate.allow(request(target), false), false);
    assert.throws(() => gate.proof(after));
  }
});

test('Only allow the native quote for the same EPP phone or cart during assessment', () => {
  const quote = trade.current.replace('/users/current', '/' + sku + '/assessment/TRADE_IN');
  const gate = offered();
  assert.ok(gate.allow(request(quote), false));
  assert.equal(trade.guard(cfg).allow(request(quote), false), false);
  for (const url of [quote.replace(sku, 'OTHER'), quote.replace('co_epp_agre', 'co'),
    trade.current + '/carts/other/assessment/TRADE_IN/json']) {
    assert.equal(offered().allow(request(url), false), false);
  }
  gate.armService();
  assert.equal(gate.allow(request(quote), false), false);
});

test('Trade-in must survive reload with the same programme, phone and linked service', () => {
  const gate = offered();
  assert.ok(gate.allow(request(trade.current + '/carts/current/assessment/TRADE_IN/json'), false));
  const pending = gate.armService();
  assert.throws(() => gate.proof(after));
  const attachRequest = request(attach);
  assert.ok(gate.allow(attachRequest, false));
  assert.equal(pending.request, attachRequest);
  assert.deepEqual(gate.proof(after), { sku, currency: 'COP', service: 'TRADE_IN', persisted: true });
  for (const patch of [{ code: 'other' }, { totalItems: 0 }, { hasTradeIn: false }, { entries: [product] },
    { externalServiceEntries: [{ ...linked, serviceType: 'TRADE_UP' }] },
    { externalServiceEntries: [{ ...linked, orderEntry: { ...linked.orderEntry, entryNumber: 4 } }] }]) {
    assert.throws(() => gate.proof({ ...after, ...patch }));
  }
  assert.equal(gate.allow(attachRequest, false), false);
  assert.throws(() => gate.verify());
});
