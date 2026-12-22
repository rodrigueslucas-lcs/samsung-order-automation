const test = require('node:test');
const assert = require('node:assert/strict');
const care = require('../../utils/peDstPdpCare.cjs');
const { shop, api, site } = require('../../utils/peDstPdpTrade.cjs');

const env = { TEST_MARKET: 'PE', TEST_SUITE: 'DST', TEST_STORE: 'BASE_STORE', DST_ENVIRONMENT: 'S2', DST_PRIORITY: 'P2' };
const info = { title: 'SAM-25071 @dst @pe @base-store' };
const config = {
  market: 'PE', environment: 'S2', cartUrl: new URL('/pe/cart', shop),
  setupUrl: new URL('/getcookie.html', shop), baseUrl: new URL('/pe/', shop),
};
const quote = { planSku: 'P-TEST-PERU', price: 125.50 };
const pen = value => ({ currencyIso: 'PEN', value });
const phone = { product: { code: care.sku }, quantity: 1, totalPrice: pen(1200),
  selectedAddedServices: [{ quantity: 1, serviceProduct: { code: quote.planSku } }] };
const plan = { product: { code: quote.planSku }, isServiceEntry: true, quantity: 1, totalPrice: pen(quote.price) };
const cart = { code: 'test', entries: [phone, plan], totalPrice: pen(1325.50) };

test('SAM-25071 requires PE S2 guest and the Zephyr SKU without substitution', () => {
  assert.equal(care.sku, 'SM-F731BLGAXXV');
  care.assertScope(info, config, env);
  for (const change of [{ TEST_STORE: 'EPP' }, { TEST_SUITE: 'QST' }, { DST_ENVIRONMENT: 'S1' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PROFILE_WRITE: '1' },
    { ALLOW_REWARDS_REDEEM: '1' }, { ALLOW_CRONJOB_RUN: '1' }]) {
    assert.throws(() => care.assertScope(info, config, { ...env, ...change }));
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-25072 @dst' }]) {
    assert.throws(() => care.assertScope({ ...info, ...change }, config, env));
  }
  assert.throws(() => care.assertScope(info, { ...config, cartUrl: new URL('/cl/cart', shop) }, env));
});

test('PE permits only the native PDP add endpoint, never cart-service writes', () => {
  const endpoint = api + site + 'addToCart/multi/';
  const request = (url, method = 'POST') => ({ method: () => method, url: () => url });
  assert.equal(care.isAdd(request(endpoint)), true);
  assert.equal(care.isAdd(request(endpoint, 'GET')), false);
  for (const url of [endpoint.replace('/pe/', '/cl/'), endpoint.replace('s2-api-', 's1-api-'),
    api + site + 'users/current/carts/current/entries/0/services']) assert.equal(care.isAdd(request(url)), false);
});

test('PE rejects an ambiguous quote or missing plan identifier before Add', () => {
  assert.deepEqual(care.identifyPlan('data-plan="P-TEST-PERU"', 'Samsung Care+ S/ 125.50'), quote);
  assert.throws(() => care.identifyPlan('P-TEST-PERU P-ALTERNATE', 'S/ 125.50'));
  assert.throws(() => care.identifyPlan('', 'S/ 125.50'));
  for (const text of ['S/ 125.50 S/ 50.00', '$125.50', 'S/ 0.00', 'S/ 125.555']) {
    assert.throws(() => care.identifyPlan('P-TEST-PERU', text));
  }
});

test('PE requires the original empty guest cart and the same paid phone, linked plan and PEN total', () => {
  assert.equal(care.emptyCart({ code: 'test', entries: [] }), 'test');
  for (const candidate of [cart, { entries: [] }, { code: 'test', entries: [], externalServiceEntries: [{}] }]) {
    assert.throws(() => care.emptyCart(candidate));
  }
  assert.equal(care.persisted(cart, 'test', quote).servicePrice, quote.price);
  for (const change of [{ code: 'other' }, { entries: [phone] }, { entries: [phone, plan, plan] },
    { entries: [{ ...phone, selectedAddedServices: [] }, plan] },
    { entries: [{ ...phone, product: { code: 'SM-F741BLBKPEO' } }, plan] },
    { entries: [phone, { ...plan, quantity: 2 }] }, { entries: [phone, { ...plan, totalPrice: pen(100) }] },
    { totalPrice: pen(1200) }, { totalPrice: { currencyIso: 'CLP', value: 1325.50 } }]) {
    assert.throws(() => care.persisted({ ...cart, ...change }, 'test', quote));
  }
  assert.throws(() => care.persisted(cart, 'test', { ...quote, planSku: 'P-OTHER' }));
});
test('PE care recognizes only the observed same-origin WMC redirect', () => {
  const path = '/apps/samsung/login/content/login.html';
  assert.equal(care.isWmcRedirect(path + '?source=example'), true);
  for (const location of [null, undefined, 'https://example.org' + path, '/pe/', '/login', path + '/other']) {
    assert.equal(care.isWmcRedirect(location), false);
  }
});
