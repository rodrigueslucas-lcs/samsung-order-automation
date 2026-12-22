const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { forMarket, outgoingIdentity } = require('../../utils/dstEppCartLogout.cjs');
const { getEppConfig } = require('../../config/markets/epp');

for (const [market, id, programme, currencyIso] of [
  ['MX', 'SAM-25031', 'pymesmx', 'MXN'], ['PE', 'SAM-25122', 'pe_membership_vip', 'PEN'],
  ['CL', 'SAM-24849', 'alianzas', 'CLP'], ['CO', 'SAM-24939', 'co_epp_agre', 'COP'],
]) {
  test(market + ' EPP logout requires the right programme, two distinct customers and isolated carts', () => {
    const policy = forMarket(market);
    const root = 'https://stg2.shop.samsung.com/' + market.toLowerCase() + '/multistore/' + programme + '/' + programme + '/';
    const sku = 'QA-DEVICE';
    const cfg = getEppConfig(market, { ENVIRONMENT: 'S2', [market + '_EPP_PROGRAM']: programme,
      [market + '_EPP_QST_SKU']: sku, [market + '_EPP_QST_PDP_URL']: root + 'p/' + sku });
    const run = (...flags) => plan(['sam', id, ...flags], { DST_DIRECT_LOGIN_ID: id });
    const env = { ...run('--env=S2', '--headed').env, AUTH_MARKET_LEASE: 'market',
      AUTH_MARKET_LEASE_MARKET: market.toLowerCase(), AUTH_MARKET_LEASE_ENVIRONMENT: 'S2', EPP_LEASE_TOKEN: 'programme' };
    assert.equal(env.DST_DIRECT_LOGIN_ID, id);
    const info = { title: id + ' Cart value when Reg user logs out' };
    policy.assertRun(cfg, info, env);
    assert.throws(() => policy.assertRun({ ...cfg, program: 'other' }, info, env));
    assert.throws(() => policy.assertRun(cfg, info, { ...env, ALLOW_ORDER_SUBMIT: '1' }));
    for (const flags of [['--env=S2', '--headed', '--list'], ['--env=S1', '--headed'], ['--env=S2', '--headless']])
      assert.equal(run(...flags).env.DST_DIRECT_LOGIN_ID, '');
    const customer = { uid: 'first', email: 'first@example.invalid' };
    const previous = { uid: 'second', code: 'previous' };
    const cart = { code: 'new', entries: [], totalUnitCount: 0, totalPrice: { value: 0, currencyIso } };
    policy.requireEmpty(customer, customer.email, cart, previous);
    assert.throws(() => policy.requirePair('s***@example.invalid', customer.email));
    for (const key of ['appliedVouchers', 'externalServiceEntries']) {
      assert.throws(() => policy.requireEmpty(customer, customer.email, { ...cart, [key]: [{}] }, previous));
    }
    assert.throws(() => policy.requireEmpty(customer, customer.email, cart, { ...previous, uid: 'first' }));
    assert.throws(() => policy.requireEmpty(customer, customer.email, cart, { ...previous, code: 'new' }));
    assert.throws(() => policy.requireEmpty(customer, customer.email, { ...cart, entries: [sku] }, previous));
    const price = { value: 100, currencyIso };
    const paid = { ...cart, totalUnitCount: 1, totalPrice: price, entries: [{ product: { code: sku }, quantity: 1, totalPrice: price }] };
    policy.assertSource(paid, sku, cart);
    assert.throws(() => policy.assertSource(paid, 'OTHER', cart));
    assert.throws(() => policy.assertSource({ ...paid, code: 'previous' }, sku, cart));
    assert.equal(policy.login.isHome(root), true);
    assert.equal(policy.login.isHome('https://stg2.shop.samsung.com/' + market.toLowerCase() + '/'), false);
    const writes = policy.cartWrites(sku);
    writes.arm('new');
    const request = url => ({ url: () => url, method: () => 'POST', postDataJSON: () => ({ quantity: 1, product: { code: sku } }) });
    assert.equal(writes.allow(request(policy.api + '/carts/previous/entries')), false);
    const add = request(policy.api + '/carts/new/entries');
    assert.equal(writes.allow(add), true);
    assert.equal(writes.allow(add), false);
  });
}

test('PE and CL use only the shared SECOND identity and reject mismatched references', () => {
  for (const market of ['PE', 'CL']) {
    const same = { getPrimaryEppCredentials: cfg => {
      assert.equal(cfg.authSlot, 'second');
      assert.ok(['MX', 'CO'].includes(cfg.market));
      return { email: 'qa@example.invalid' };
    } };
    assert.deepEqual(outgoingIdentity({ market }, same), { email: 'qa@example.invalid', password: null });
    assert.throws(() => outgoingIdentity({ market }, {
      getPrimaryEppCredentials: cfg => ({ email: cfg.market + '@example.invalid' }),
    }), /SHARED_SECOND_NOT_PROVEN/);
  }
});
