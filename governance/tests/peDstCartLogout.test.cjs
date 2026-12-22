const test = require('node:test');
const assert = require('node:assert/strict');
const { getPeQstConfig } = require('../../config/markets/pe');
const { plan } = require('../../utils/samRunner.cjs');
const { cartLogoutContract } = require('../../utils/dstCartLogout.cjs');
const pe = cartLogoutContract('PE');
const config = getPeQstConfig({ PE_QST_ENVIRONMENT: 'S2' });
const select = (...args) => plan(['sam', pe.id, ...args], {});
const email = 'test@example.invalid';

test('Peru uses its own direct S2 headed lease and rejects unsafe account switches', () => {
  assert.equal(pe.id, 'SAM-25077');
  const run = select('--env=S2', '--headed');
  assert.deepEqual(run.cases.map(row => row.spec), ['tests/markets/pe/dst/base-store/cart-logout.spec.js']);
  const info = { title: pe.id + ' @dst' };
  const env = { ...run.env, AUTH_MARKET_LEASE: 'fixture', AUTH_MARKET_LEASE_MARKET: 'pe', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2' };
  pe.assertRun(config, info, env);
  for (const override of [{ TEST_MARKET: 'CL' }, { AUTH_MARKET_LEASE_MARKET: 'cl' }, { PE_AUTH_AUTO_RENEW: '1' },
    { DST_DIRECT_LOGIN_ID: 'SAM-24805' }, { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_PROFILE_WRITE: '1' }]) {
    assert.throws(() => pe.assertRun(config, info, { ...env, ...override }), /PE_CART_SWITCH_DIRECT_HEADED_S2_REQUIRED/);
  }
  for (const flags of [['--env=S2', '--headed', '--list'], ['--env=S1', '--headed'], ['--env=S2', '--headless']]) {
    assert.equal(select(...flags).env.DST_DIRECT_LOGIN_ID, '');
  }
  assert.throws(() => pe.requirePair(undefined, email), /PE_CART_SWITCH_DISTINCT_ACCOUNTS/);
  assert.throws(() => pe.requirePair(email.toUpperCase(), email), /PE_CART_SWITCH_DISTINCT_ACCOUNTS/);
  assert.throws(() => cartLogoutContract('MX'), /Unsupported/);
});

test('Peru proves a different cart and a single paid SKU with exact PEN precision', () => {
  const user = { uid: 'new', email };
  const price = (value, currencyIso = 'PEN') => ({ value, currencyIso });
  const before = { user, cart: { code: 'new-cart', entries: [], totalPrice: price(0) } };
  pe.requireEmpty(before, email, { uid: 'old', code: 'old-cart' });
  for (const previous of [{ uid: 'new', code: 'old-cart' }, { uid: 'old', code: 'new-cart' }]) {
    assert.throws(() => pe.requireEmpty(before, email, previous), /INDEPENDENT_CART/);
  }
  const prove = totalPrice => pe.requireAdded(before, { user, cart: { code: before.cart.code, totalPrice,
    entries: [{ product: { code: config.sku }, quantity: 1, totalPrice }] } }, email, config.sku);
  assert.deepEqual(prove(price(4198.99)), { uid: 'new', code: 'new-cart' });
  for (const invalid of [price(0), price(1.001), price(1, 'CLP'), price('1'), price(Infinity)]) {
    assert.throws(() => prove(invalid), /PRODUCT_NOT_PROVEN/);
  }
  assert.equal(pe.contactMatches(user, email, { email: 'other@example.invalid' }), false);
});
