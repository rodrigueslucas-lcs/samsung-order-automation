const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { plan } = require('../../utils/samRunner.cjs');
const { getMxConfig } = require('../../utils/mxConfig');
const { cartLogoutContract } = require('../../utils/dstCartLogout.cjs');
const { mxLogoutAccounts } = require('../../utils/dstSecondIdentity.cjs');

const id = 'SAM-24986';
const info = { title: id + ' @qst', retry: 0, repeatEachIndex: 0 };
const contract = cartLogoutContract('MX', 'QST');
const interactive = { MX_QST_CART_LOGOUT: 'interactive' };
const direct = ['sam', id, '--env=S2', '--headed'];
const env = { ...plan(direct, interactive).env, AUTH_MARKET_LEASE: 'mock', AUTH_MARKET_LEASE_MARKET: 'mx',
  AUTH_MARKET_LEASE_ENVIRONMENT: 'S2' };
const mx = getMxConfig(env);
const cfg = { ...mx, market: mx.country, setupUrl: mx.bootstrapUrl };
const primary = { email: 'first@example.invalid' };
const price = value => ({ currencyIso: 'MXN', value });
const account = slot => ({
  user: { uid: slot, email: slot + '@example.invalid', firstName: 'QA', lastName: slot },
  cart: { code: 'cart-' + slot, entries: [], totalItems: 0, totalPrice: price(0) },
});

test('SAM-24986 keeps default campaign and discovery separate from the direct headed interactive login', () => {
  contract.assertRun(cfg, info, env);
  assert.equal(contract.suite, 'QST');
  assert.throws(() => cartLogoutContract('MX'));
  assert.equal(plan(direct, {}).env.MX_QST_DIRECT_LOGOUT_ID, undefined);
  const list = plan([...direct, '--list'], { ...interactive, MX_QST_DIRECT_LOGOUT_ID: id });
  assert.equal(list.env.MX_QST_DIRECT_LOGOUT_ID, undefined);
  assert.equal(list.env.MX_QST_CART_LOGOUT, undefined);
  for (const args of [['sam', id, '--env=S1', '--headed'], ['sam', id, '--env=S2']]) {
    assert.throws(() => plan(args, interactive));
  }
  for (const patch of [{ TEST_SUITE: 'DST' }, { TEST_STORE: 'EPP' }, { MX_QST_CART_LOGOUT: '' },
    { MX_QST_DIRECT_LOGOUT_ID: '' }, { MX_QST_TARGET_IDS: id + ',SAM-24962' }, { TEST_MARKET: 'CO' },
    { MX_QST_HOME_LOGIN: 'interactive' }, { MX_AUTH_SLOT: 'second' }, { MX_AUTH_AUTO_RENEW: '1' },
    { MX_QST_SECOND_AUTH_STATE: 'other' }, { MX_QST_SECOND_SESSION_STORAGE: 'other' },
    { CI: '1' }, { AUTH_MARKET_LEASE: '' }, { AUTH_MARKET_LEASE_MARKET: 'co' }, { AUTH_KEEPALIVE: '1' },
    { BROWSER_MODE: 'headless' }, { PW_TRACE: '1' }, { PW_VIDEO: '1' }, { DEBUG: 'pw:api' },
    { PLAYWRIGHT_NO_COPY_PROMPT: '0' }, { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' },
    { ALLOW_PROFILE_WRITE: '1' }, { ALLOW_REWARDS_REDEEM: '1' }, { ALLOW_CRONJOB_RUN: '1' }]) {
    assert.throws(() => contract.assertRun(cfg, info, { ...env, ...patch }), /BLOCKED/);
  }
  assert.throws(() => contract.assertRun(cfg, { ...info, retry: 1 }, env));
  assert.throws(() => contract.assertRun({ ...cfg, cartUrl: new URL('/co/cart', cfg.baseUrl) }, info, env));
});

test('Both saved identities and empty carts must be independently proven before either Add', async () => {
  const calls = [];
  async function preflight(first, second, settings = env) {
    return mxLogoutAccounts(cfg, info, primary, settings, async (market, slot, includeCart) => {
      calls.push([market, slot, includeCart]);
      return slot === 'primary' ? first : second;
    });
  }
  const first = account('first'), second = account('second');
  await assert.rejects(preflight(first, second, { ...env, AUTH_MARKET_LEASE: '' }));
  assert.equal(calls.length, 0);
  const pair = await preflight(first, second);
  assert.deepEqual(calls, [['mx', 'second', true], ['mx', 'primary', true]]);
  assert.equal(pair.outgoing.email, second.user.email);
  assert.equal(pair.incoming, primary);
  for (const patch of [{ entries: [{ quantity: 1 }] }, { totalItems: 1 }, { appliedVouchers: [{}] },
    { totalPrice: price(1) }, { hasTradeUp: true }, { externalServiceEntries: [{}] }]) {
    await assert.rejects(preflight({ ...first, cart: { ...first.cart, ...patch } }, second));
    await assert.rejects(preflight(first, { ...second, cart: { ...second.cart, ...patch } }));
  }
  await assert.rejects(preflight(first, first));
  await assert.rejects(preflight(first, { ...second, cart: first.cart }));
  await assert.rejects(preflight(first, { ...second, user: { ...second.user, uid: first.user.uid } }));
  await assert.rejects(preflight(account('other'), second));
});

test('Positive MXN value, logout to anonymous empty cart, distinct new cart and exact contact are required', () => {
  const outgoing = account('second'), incoming = account('first');
  const line = { quantity: 1, product: { code: cfg.sku }, totalPrice: price(1099.99) };
  const added = { user: outgoing.user, cart: { code: outgoing.cart.code, entries: [line], totalPrice: line.totalPrice } };
  const previous = contract.requireAdded(outgoing, added, outgoing.user.email, cfg.sku);
  for (const invalid of [price(0), price(1.001), { currencyIso: 'PEN', value: 1 }]) {
    assert.throws(() => contract.requireAdded(outgoing, { ...added, cart: { ...added.cart, totalPrice: invalid } },
      outgoing.user.email, cfg.sku));
  }
  const guest = { user: { uid: 'anonymous' }, cart: account('guest').cart };
  contract.requireSignedOut(guest, previous);
  assert.throws(() => contract.requireSignedOut({ ...guest, cart: outgoing.cart }, previous));
  assert.throws(() => contract.requireSignedOut(incoming, previous));
  assert.throws(() => contract.requireSignedOut({ ...guest, cart: { ...guest.cart, entries: [line] } }, previous));
  contract.requireEmpty(incoming, primary.email, previous);
  assert.throws(() => contract.requireEmpty({ ...incoming, cart: outgoing.cart }, primary.email, previous));
  assert.equal(contract.contactMatches(incoming.user, primary.email, incoming.user), true);
  for (const patch of [{ email: outgoing.user.email }, { firstName: '' }, { lastName: 'other' }]) {
    assert.equal(contract.contactMatches(incoming.user, primary.email, { ...incoming.user, ...patch }), false);
  }
});

test('MX allows two fresh sign-ins, one logout, one Add per cart and no DELETE, profile or payment', () => {
  const guard = contract.guard(cfg.sku);
  const request = (method, url) => ({ method: () => method, url: () => url, isNavigationRequest: () => false,
    postDataJSON: () => ({ product: { code: cfg.sku }, quantity: 1 }) });
  const add = request('POST', contract.api + '/carts/current/entries');
  const logout = request('GET', contract.root + 'logout');
  for (const slot of ['second', 'first']) {
    guard.startLogin();
    guard.finishLogin();
    assert.equal(guard.allow(add), false);
    guard.armCart(slot);
    for (const action of [request('DELETE', add.url()), request('PATCH', contract.api + '/profile'),
      request('POST', contract.api + '/orders'), request('POST', contract.root + 'payment'),
      request('POST', contract.api + '/carts/other/entries')]) assert.equal(guard.allow(action), false);
    assert.equal(guard.allow(add), true);
    assert.equal(guard.allow(add), false);
    guard.verifyAdded();
    if (slot === 'second') {
      guard.startLogout();
      assert.equal(guard.allow(logout), true);
      guard.finishLogout();
    }
    assert.equal(guard.allow(logout), false);
  }
  assert.throws(() => guard.startLogin());
  assert.throws(() => guard.startLogout());
});

test('Interactive MX never restores, renews or exports either identity through authenticated fixture hooks', async () => {
  const source = fs.readFileSync('tests/markets/mx/dst/base-store/mx.auth.fixture.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/^export \{ expect \};/gm, '').replace(/^export /gm, '');
  function load(settings) {
    const hooks = {};
    const base = { extend(options) {
      hooks.storageState = options.storageState;
      return { use(v) { hooks.use = v; }, beforeAll() {},
        beforeEach(fn) { hooks.prepare = fn; }, afterEach(fn) { hooks.preserve = fn; } };
    } };
    vm.runInNewContext(source, { base, process: { env: settings }, mxConfigModule: {}, mxStagingGuard: {},
      mxAuthState: { hasAuthState: () => true, AUTH_STATE_PATH: 'saved' } });
    return hooks;
  }
  const fresh = load(env);
  assert.equal(fresh.storageState.cookies.length + fresh.storageState.origins.length, 0);
  assert.equal(fresh.preserve, undefined);
  assert.deepEqual({ ...fresh.use }, { trace: 'off', video: 'off', screenshot: 'off' });
  await fresh.prepare({}, info);
  await assert.rejects(fresh.prepare({}, { title: 'SAM-24962 @qst' }));
  const campaign = load({});
  assert.equal(campaign.storageState, 'saved');
  assert.equal(campaign.prepare.name, 'prepareRegisteredSession');
  assert.equal(campaign.preserve.name, 'preserveRegisteredSession');
});
