const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getCoQstConfig } = require('../../config/markets/co');
const trade = require('../../utils/coDstTradeIn.cjs');

const cfg = getCoQstConfig({ CO_QST_ENVIRONMENT: 'S2', CO_QST_SKU: trade.cartSku });
const { pdpId, cartId, cartSku: sku } = trade;
const empty = { code: 'cart-a', entries: [], totalUnitCount: 0 };
const money = { currencyIso: 'COP', value: 1450000 };
const line = { entryNumber: 2, quantity: 1, product: { code: sku }, totalPrice: money,
  availableServices: [{ serviceCategory: { code: 'tradein' } }] };
const source = { code: empty.code, entries: [line], totalUnitCount: 1, totalPrice: money };
const service = { serviceType: 'TRADE_IN', serviceProduct: { code: 'TRADE-SERVICE' }, quantity: 1 };
const linked = { ...service, orderEntry: { entryNumber: 2, product: { code: sku } } };
const confirmed = { ...source, hasTradeIn: true, entries: [{ ...line, selectedAddedServices: [service] }],
  externalServiceEntries: [linked] };

test('Trade-in is restricted to isolated single CO S2 cases with private capture and no financial grants', () => {
  for (const id of [pdpId, cartId]) {
    const info = { title: id + ' Trade-in', retry: 0, repeatEachIndex: 0 };
    const env = { DST_DIRECT_TRADE_ID: id, TEST_MARKET: 'CO', TEST_STORE: 'BASE_STORE', TEST_SUITE: 'DST',
      DST_ENVIRONMENT: 'S2', DST_PRIORITY: 'P2', ENVIRONMENT: 'S2', CO_QST_ENVIRONMENT: 'S2',
      AUTH_MARKET_LEASE: 'fixture', AUTH_MARKET_LEASE_MARKET: 'co', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2',
      ALLOW_PROFILE_WRITE: '0', ALLOW_PAYMENT_SUBMIT: '0', ALLOW_ORDER_SUBMIT: '0', ALLOW_CRONJOB_RUN: '0',
      ALLOW_REWARDS_REDEEM: '0', PW_VIDEO: '0', PW_TRACE: '0', PLAYWRIGHT_NO_COPY_PROMPT: '1',
      CO_TRADE_IN_IMEI: '0'.repeat(15) };
    assert.equal(trade.scope(id, info, cfg, env), env.CO_TRADE_IN_IMEI);
    for (const missing of [undefined, '']) {
      const local = { ...env, CO_TRADE_IN_IMEI: missing };
      const imei = trade.scope(id, info, cfg, local);
      assert.ok(/^00\d{13}$/.test(imei));
      const sum = [...imei].reverse().reduce((acc, n, index) =>
        acc + (index % 2 ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][n] : Number(n)), 0);
      assert.equal(sum % 10, 0);
      assert.equal(local.CO_TRADE_IN_IMEI, missing);
      assert.throws(() => trade.scope(id, info, cfg, { ...local, CI: '1' }));
    }
    for (const patch of [{ DST_DIRECT_TRADE_ID: '' }, { DST_DIRECT_TRADE_ID: id === pdpId ? cartId : pdpId },
      { TEST_STORE: 'EPP' }, { CO_AUTH_SLOT: 'second' }, { TEST_MARKET: 'MX' }, { AUTH_MARKET_LEASE: '' },
      { ALLOW_PROFILE_WRITE: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' },
      { PLAYWRIGHT_NO_COPY_PROMPT: '' }, { PW_TRACE: '1' }, { PW_VIDEO: '1' }, { DST_ENVIRONMENT: 'S1' },
      { CO_TRADE_IN_IMEI: 'not-a-number' }]) {
      assert.throws(() => trade.scope(id, info, cfg, { ...env, ...patch }));
    }
    assert.throws(() => trade.scope(id, { ...info, retry: 1 }, cfg, env));
    assert.throws(() => trade.scope(id, info, { ...cfg, cartUrl: new URL('/mx/cart', cfg.baseUrl) }, env));
  }
});

test('Existing contents, other offers and a changed source are blocked before an assessment', () => {
  trade.requireEmpty(empty);
  trade.requireEmpty({ code: empty.code, entries: [], totalItems: 0 });
  const single = { code: empty.code, entries: [line], totalItems: 1, totalPrice: money };
  assert.equal(trade.requireOffer(single, empty.code, sku), line.entryNumber);
  assert.throws(() => trade.requireOffer({ ...single, entries: [{ ...line, quantity: 2 }] }, empty.code, sku));
  assert.throws(() => trade.requireOffer({ ...single, totalUnitCount: 2 }, empty.code, sku));
  for (const cart of [source, null, { ...empty, code: '' }, { ...empty, hasTradeIn: true },
    { ...empty, externalServiceEntries: [linked] }, { ...empty, totalUnitCount: 1 }]) {
    assert.throws(() => trade.requireEmpty(cart));
  }
  assert.equal(trade.requireOffer(source, empty.code, sku), 2);
  for (const cart of [confirmed, { ...source, code: 'other' }, { ...source, hasTradeUp: true },
    { ...source, entries: [{ ...line, availableServices: [{ serviceCategory: { code: 'tradeup' } }] }] }]) {
    assert.throws(() => trade.requireOffer(cart, empty.code, sku));
  }
});

test('Cart and PDP both require a persisted Trade-in linked to the exact phone, quantity and COP cart', () => {
  for (const entry of [undefined, 2]) {
    assert.deepEqual(trade.proveService(confirmed, empty.code, sku, entry),
      { sku, currency: 'COP', service: 'TRADE_IN', persisted: true });
    for (const patch of [{ hasTradeIn: false }, { code: 'cart-b' }, { hasTradeUp: true },
      { externalServiceEntries: [] }, { totalPrice: { ...money, currencyIso: 'PEN' } },
      { entries: [line] }, { externalServiceEntries: [linked, linked] },
      { externalServiceEntries: [{ ...linked, serviceType: 'TRADE_UP' }] },
      { externalServiceEntries: [{ ...linked, serviceProduct: { code: 'OTHER' } }] },
      { externalServiceEntries: [{ ...linked, quantity: 2 }] },
      { externalServiceEntries: [{ ...linked, orderEntry: { ...linked.orderEntry, entryNumber: 0 } }] },
      { externalServiceEntries: [{ ...linked, orderEntry: { ...linked.orderEntry, product: { code: 'OTHER' } } }] }]) {
      assert.throws(() => trade.proveService({ ...confirmed, ...patch }, empty.code, sku, entry));
    }
  }
  assert.throws(() => trade.proveService(confirmed, empty.code, sku, 0));
});

const url = trade.apis[1] + trade.current;
const add = url + 'cart-a/entries';
const attach = add + '/2/services';
const multi = trade.apis[0] + '/tokocommercewebservices/v2/co/addToCart/multi/';
const request = (value, method = 'POST', code = sku) => ({
  url: () => value, method: () => method, postDataJSON: () => ({ product: { code }, quantity: 1 }),
});

test('Allow one native add and one service POST, with no cleanup or retry', () => {
  const gate = trade.guard(cartId, cfg);
  gate.bind(empty);
  const mutation = gate.arm();
  const req = request(add);
  assert.ok(gate.allow(req, false));
  assert.equal(mutation.request, req);
  gate.assess();
  assert.ok(gate.allow(request(url + 'current/assessment/TRADE_IN/json'), false));
  gate.arm(2);
  assert.ok(gate.allow(request(attach), false));
  gate.verify();
  assert.equal(gate.allow(request(attach), false), false);
  gate.arm(2);
  assert.equal(gate.allow(request(attach), false), false);
  assert.throws(() => gate.verify());
});

test('Reject foreign cart writes, cross-market routes, checkout, WMC changes and product removal', () => {
  for (const [id, req, entry] of [
    [cartId, request(add.replace('cart-a', 'other'))], [cartId, request(add, 'POST', 'OTHER')],
    [cartId, request(add.replace('/co/', '/pe/'))], [cartId, request(attach.replace('/2/', '/4/')), 2],
    [cartId, request(attach, 'DELETE'), 2], [cartId, request(multi)], [pdpId, request(attach)],
    [pdpId, request('https://p6-pre-qa2.samsung.com/aemapi/v6/storedomain/setdata', 'GET')],
    [pdpId, request('https://stg2.shop.samsung.com/co/checkout/one', 'GET')],
    [pdpId, request(url + 'current/submitOrder')], [pdpId, request(url + 'current/payment')],
  ]) {
    const gate = trade.guard(id, cfg);
    gate.bind(empty);
    gate.arm(entry);
    assert.equal(gate.allow(req, false), false);
    assert.throws(() => gate.verify());
  }
  const gate = trade.guard(pdpId, cfg);
  assert.ok(gate.allow(request(trade.pdp, 'GET'), true));
  gate.bind(empty);
  gate.assess();
  gate.arm();
  assert.ok(gate.allow(request(multi), false));
  assert.equal(gate.allow(request(multi), false), false);
});

test('CO recommendations before cart binding neither block nor authorize a Trade-in write', () => {
  const path = trade.apis[0] + '/tokocommercewebservices/v2/co/recommendation/users/current/getProductRecommendations';
  const gate = trade.guard(pdpId, cfg);
  assert.ok(gate.allow(request(path), false));
  gate.verify();
  gate.bind(empty);
  assert.equal(gate.allow(request(multi), false), false);
  for (const invalid of [request(path, 'DELETE'), request(path + '/extra'), request(path.replace('/co/', '/pe/'))]) {
    assert.equal(trade.guard(pdpId, cfg).allow(invalid, false), false);
  }
});
