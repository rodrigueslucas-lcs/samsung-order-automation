const test = require('node:test');
const assert = require('node:assert/strict');
const { getClQstConfig } = require('../../config/markets/cl');
const { plan } = require('../../utils/samRunner.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { id, root, api, assertRun, requirePair, requireIdentity, requireEmpty, requireAdded, contactMatches, guard } =
  require('../../utils/clDstCartLogout.cjs');

const config = getClQstConfig({ CL_QST_ENVIRONMENT: 'S2' });
const info = { title: id + ' @dst @cl @base-store @p2 @registered', retry: 0, repeatEachIndex: 0 };
const env = {
  DST_DIRECT_LOGIN_ID: id, TEST_MARKET: 'CL', TEST_STORE: 'BASE_STORE', TEST_SUITE: 'DST', DST_PRIORITY: 'P2',
  ENVIRONMENT: 'S2', DST_ENVIRONMENT: 'S2', BROWSER_MODE: 'headed', PLAYWRIGHT_NO_COPY_PROMPT: '1',
  AUTH_MARKET_LEASE: 'fixture', AUTH_MARKET_LEASE_MARKET: 'cl', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2',
  ALLOW_ORDER_SUBMIT: '0', ALLOW_PAYMENT_SUBMIT: '0', ALLOW_PROFILE_WRITE: '0', ALLOW_REWARDS_REDEEM: '0',
  ALLOW_CRONJOB_RUN: '0',
};
const first = 'first@example.invalid';
const second = 'second@example.invalid';
const price = value => ({ value, currencyIso: 'CLP' });
const empty = (uid, email, code) => ({ user: { uid, email }, cart: { code, entries: [], totalPrice: price(0) } });
const item = { product: { code: config.sku }, quantity: 1, totalPrice: price(100) };
const start = empty('outgoing', second, 'cart-a');
const added = { user: start.user, cart: { ...start.cart, entries: [item], totalPrice: price(100) } };

test('SAM allows a fresh CL cart switch only for the single direct headed S2 case', () => {
  const select = (...flags) => plan(['sam', id, ...flags], { DST_DIRECT_LOGIN_ID: id });
  const run = select('--env=S2', '--headed');
  assert.equal(run.cases.length, 1);
  assert.equal(run.cases[0].spec, 'tests/markets/cl/dst/base-store/cart-logout.spec.js');
  assert.equal(run.cases[0].kind, 'cart-logout');
  assert.equal(run.env.DST_DIRECT_LOGIN_ID, id);
  assert.equal(run.env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
  assert.ok(run.command.includes('--trace=off'));
  assertRun(config, info, { ...run.env, AUTH_MARKET_LEASE: 'fixture',
    AUTH_MARKET_LEASE_MARKET: 'cl', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2' });
  for (const flags of [['--env=S2', '--headed', '--list'], ['--env=S1', '--headed'], ['--env=S2', '--headless']]) {
    assert.equal(select(...flags).env.DST_DIRECT_LOGIN_ID, '');
  }
  const campaign = executionPlan(['CL', '--store', 'BASE_STORE', '--priority', 'P2', '--ids', id], run.env);
  assert.equal(campaign.childEnv.DST_DIRECT_LOGIN_ID, '');
});

test('SAM-24805 requires an isolated direct headed S2 execution with no write grants or retries', () => {
  assert.equal(id, 'SAM-24805');
  assertRun(config, info, env);
  for (const change of [{ DST_DIRECT_LOGIN_ID: '' }, { TEST_STORE: 'EPP' }, { BROWSER_MODE: 'headless' },
    { TEST_MARKET: 'PE' }, { DST_PRIORITY: 'P1' }, { TEST_SUITE: 'QST' }, { DST_ENVIRONMENT: 'S1' },
    { AUTH_MARKET_LEASE: '' }, { AUTH_MARKET_LEASE_MARKET: 'co' }, { AUTH_MARKET_LEASE_ENVIRONMENT: 'S1' },
    { AUTH_KEEPALIVE: '1' }, { CL_AUTH_AUTO_RENEW: '1' },
    { PLAYWRIGHT_NO_COPY_PROMPT: '' }, { CI: 'true' }, { JENKINS_HOME: 'test' }, { PWDEBUG: '1' },
    { PW_TRACE: '1' }, { PW_VIDEO: '1' }, { ALLOW_PROFILE_WRITE: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' },
    { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_CRONJOB_RUN: '1' }, { ALLOW_REWARDS_REDEEM: '1' }]) {
    assert.throws(() => assertRun(config, info, { ...env, ...change }), /DIRECT_HEADED_S2/);
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: id + '0 @dst' }]) {
    assert.throws(() => assertRun(config, { ...info, ...change }, env), /DIRECT_HEADED_S2/);
  }
  for (const change of [{ market: 'PE' }, { environment: 'S1' }, { cartUrl: new URL('/pe/cart', root) },
    { sku: 'OTHER' }, { pdpUrl: new URL('/cl/multistore/test/p/' + config.sku, root) }]) {
    assert.throws(() => assertRun({ ...config, ...change }, info, env), /STOREFRONT/);
  }
});

test('checkout uses the second login email and every available account name field', () => {
  const user = { uid: 'incoming', email: first, firstName: 'Test', lastName: 'User' };
  assert.equal(contactMatches(user, first, { email: first, firstName: 'test', lastName: 'User' }), true);
  assert.equal(contactMatches(user, first, { ...user, email: second }), false);
  assert.equal(contactMatches(user, first, { ...user, firstName: 'Other' }), false);
  assert.equal(contactMatches(user, first, { ...user, lastName: '' }), false);
  assert.throws(() => contactMatches(user, second, user), /WRONG_ACCOUNT/);
});

test('the incoming identity and empty cart must both differ from the previous owner', () => {
  requirePair(second, first);
  for (const wrong of ['', undefined, 'not-an-email', ' SECOND@EXAMPLE.INVALID ']) {
    assert.throws(() => requirePair(second, wrong), /DISTINCT_ACCOUNTS/);
  }
  for (const user of [{ uid: 'anonymous', email: second }, { uid: 'guest-1', email: second },
    { uid: first, email: second }, { uid: second, email: first }, { uid: '' }]) {
    assert.throws(() => requireIdentity(user, second), /WRONG_ACCOUNT/);
  }
  requireEmpty(start, second);
  const previous = requireAdded(start, added, second, config.sku);
  const next = empty('incoming', first, 'cart-b');
  requireEmpty(next, first, previous);
  assert.throws(() => requireEmpty(empty('outgoing', first, 'cart-b'), first, previous), /INDEPENDENT/);
  for (const change of [{ code: 'cart-a' }, { entries: [item] }, { totalPrice: price(1) }, { totalItems: 1 },
    { appliedVouchers: [{}] }, { externalServiceEntries: [{}] }, { hasTradeIn: true }]) {
    assert.throws(() => requireEmpty({ ...next, cart: { ...next.cart, ...change } }, first, previous), /INDEPENDENT/);
  }
});

test('a fresh native read must prove the same account, cart and one paid SKU after the Add', () => {
  for (const change of [{ code: 'another' }, { totalPrice: price(0) }, { entries: [item, item] },
    ...[{ quantity: 2 }, { product: { code: 'OTHER' } }, { giveAway: true }, { isServiceEntry: true },
      { totalPrice: price(0) }, { totalPrice: { value: 1, currencyIso: 'USD' } }].map(x => ({ entries: [{ ...item, ...x }] }))]) {
    assert.throws(() => requireAdded(start, { ...added, cart: { ...added.cart, ...change } }, second, config.sku), /NOT_PROVEN/);
  }
  assert.throws(() => requireAdded(start, { ...added, user: { uid: 'different', email: second } }, second, config.sku),
    /NOT_PROVEN/);
});

function request(method, url, body = { product: { code: config.sku }, quantity: 1 }) {
  return { method: () => method, url: () => url, postDataJSON: () => body, isNavigationRequest: () => false };
}
const add = request('POST', api + '/carts/current/entries');
const logout = request('GET', root + 'logout');

test('two fresh logins allow one logout of SECOND only and one Add per verified cart', () => {
  const access = guard(config.sku);
  assert.equal(access.allow(logout), false);
  assert.equal(access.allow(add), false);
  assert.throws(() => access.startLogout(), /INVALID_SEQUENCE/);
  access.startLogin();
  access.finishLogin();
  assert.throws(() => access.startLogin(), /INVALID_SEQUENCE/);
  access.armCart('cart-a');
  assert.throws(() => access.verifyAdded(), /INVALID_SEQUENCE/);
  assert.equal(access.allow(add), true);
  assert.equal(access.allow(add), false);
  access.verifyAdded();
  access.startLogout();
  assert.throws(() => access.finishLogout(), /INVALID_SEQUENCE/);
  assert.equal(access.allow(logout), true);
  assert.equal(access.allow(logout), false);
  access.finishLogout();
  access.startLogin();
  access.finishLogin();
  access.armCart('cart-b');
  assert.equal(access.allow(request('POST', api + '/carts/cart-b/entries')), true);
  access.verifyAdded();
  assert.equal(access.allow(logout), false);
  assert.equal(access.allow(request('GET', 'https://account.samsung.com/iam/sign-out')), false);
  assert.throws(() => access.startLogout(), /INVALID_SEQUENCE/);
  assert.throws(() => access.startLogin(), /INVALID_SEQUENCE/);
  assert.throws(() => access.armCart('cart-b'), /INVALID_SEQUENCE/);
});

test('an armed Add cannot be used for a different product, cart, site or financial/profile mutation', () => {
  const access = guard(config.sku);
  access.startLogin();
  access.finishLogin();
  access.armCart('cart-a');
  for (const req of [
    request('POST', add.url(), { product: { code: 'OTHER' }, quantity: 1 }),
    request('POST', add.url(), { product: { code: config.sku }, quantity: 2 }),
    request('POST', add.url().replace('/cl/', '/pe/')), request('POST', api + '/carts/cart-b/entries'),
    request('POST', api + '/addresses'), request('POST', api + '/orders'), request('POST', root + 'payments'),
    request('PATCH', add.url()), request('DELETE', add.url()), request('POST', api + '/carts/current/vouchers'),
  ]) assert.equal(access.allow(req), false);
  assert.equal(access.allow(add), true);
});

test('only optional CL and PE background requests may be aborted without invalidating the cart switch', () => {
  const { cartLogoutContract } = require('../../utils/dstCartLogout.cjs');
  const post = (url, method = 'POST', nav = false) => ({
    url: () => url, method: () => method, isNavigationRequest: () => nav, resourceType: () => 'fetch',
  });
  for (const market of ['CL', 'PE']) {
    const c = cartLogoutContract(market);
    const store = c.api.replace('/users/current', '');
    const recommendations = store + '/recommendation/users/current/example';
    const analytics = store + '/order/example/analytics';
    for (const url of [recommendations, analytics, 'https://www.samsung.com/chat/api/livechat/cart/update-cart']) {
      assert.equal(c.optionalBackground(post(url)), true);
      assert.equal(c.guard('SKU').allow(post(url)), false);
      assert.equal(c.optionalBackground(post(url, 'DELETE')), false);
      assert.equal(c.optionalBackground(post(url, 'POST', true)), false);
    }
    for (const url of [analytics.replace('/analytics', '/submit'), recommendations + '/entries',
      c.api + '/orders', c.api + '/carts/current/entries', c.api + '/addresses',
      analytics.replace('samsung.com', 'example.org'), recommendations.replace('/v2/', '/v3/')]) {
      assert.equal(c.optionalBackground(post(url)), false);
    }
  }
  assert.equal(cartLogoutContract('MX', 'QST').optionalBackground(
    post('https://www.samsung.com/chat/api/livechat/cart/update-cart')), false);
});

test('the verified empty S2 cart may initialize on the exact PDP without consuming Add', () => {
  const access = guard(config.sku);
  const init = { ...request('POST', api + '/carts?fields=FULL&lang=es_CL&curr=CLP'),
    postData: () => '{}', frame: () => ({ url: () => config.pdpUrl.href }) };
  assert.equal(access.allow(init), false);
  assert.throws(() => access.verifiedEmptyCart(), /INVALID_SEQUENCE/);
  access.startLogin();
  access.finishLogin();
  access.verifiedEmptyCart();
  assert.equal(access.allow({ ...init, url: () => init.url() + '&oldCartId=previous' }), false);
  assert.equal(access.allow({ ...init, postData: () => '{"entries":[]}' }), false);
  assert.equal(access.allow({ ...init, frame: () => ({ url: () => root }) }), false);
  assert.equal(access.allow(init), true);
  access.armCart('cart-a');
  assert.equal(access.allow(add), true);
  assert.equal(access.allow(init), false);
  access.verifyAdded();
});
