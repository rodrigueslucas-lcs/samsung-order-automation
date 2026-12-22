const test = require('node:test');
const assert = require('node:assert/strict');
const { getEppConfig } = require('../../config/markets/epp');
const { plan } = require('../../utils/samRunner.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { id, api, assertRun, requirePair, requireEmpty, cartWrites } = require('../../utils/coDstEppCartLogout.cjs');

const sku = 'SM-A556ELBMLTC';
const root = 'https://stg2.shop.samsung.com/co/multistore/co_epp_agre/co_epp_agre/';
const cfg = getEppConfig('CO', { ENVIRONMENT: 'S2', CO_EPP_PROGRAM: 'co_epp_agre',
  CO_EPP_QST_SKU: sku, CO_EPP_QST_PDP_URL: root + 'p/' + sku });
const info = { title: id + ' Cart value when Reg user logs out', retry: 0, repeatEachIndex: 0 };
const select = (...flags) => plan(['sam', id, ...flags], { DST_DIRECT_LOGIN_ID: id });

test('SAM limits CO EPP cart logout to one direct headed S2 case, never list or campaign', () => {
  assert.equal(id, 'SAM-24939');
  const run = select('--env=S2', '--headed');
  assert.equal(run.cases.length, 1);
  assert.equal(run.cases[0].spec, 'tests/markets/co/dst/epp/cart-logout.spec.js');
  assert.equal(run.cases[0].kind, 'epp-cart-logout');
  assert.equal(run.env.DST_DIRECT_LOGIN_ID, id);
  assert.equal(run.env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
  assert.ok(run.command.includes('--trace=off'));
  for (const gate of ['ALLOW_ORDER_SUBMIT', 'ALLOW_PAYMENT_SUBMIT', 'ALLOW_PROFILE_WRITE']) {
    assert.equal(run.env[gate], '0');
  }
  for (const flags of [['--env=S2', '--headed', '--list'], ['--env=S1', '--headed'], ['--env=S2', '--headless']]) {
    assert.equal(select(...flags).env.DST_DIRECT_LOGIN_ID, '');
  }
  const campaign = executionPlan(['CO', '--store', 'EPP', '--priority', 'P2', '--ids', id], run.env);
  assert.equal(campaign.childEnv.DST_DIRECT_LOGIN_ID, '');
});

test('CO programme, current leases and redacted one-shot local execution are required', () => {
  const env = { ...select('--env=S2', '--headed').env,
    AUTH_MARKET_LEASE: 'market', EPP_LEASE_TOKEN: 'programme',
    AUTH_MARKET_LEASE_MARKET: 'co', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2' };
  assertRun(cfg, info, env);
  for (const patch of [{ DST_DIRECT_LOGIN_ID: 'SAM-24926' }, { EPP_LEASE_TOKEN: '' },
    { EPP_LEASE_TOKEN: 'market' }, { AUTH_MARKET_LEASE_MARKET: 'mx' }, { TEST_STORE: 'BASE_STORE' },
    { CI: 'true' }, { PW_TRACE: '1' }, { PW_VIDEO: '1' }, { PLAYWRIGHT_NO_COPY_PROMPT: '' },
    { BROWSER_MODE: 'headless' }, { DST_ENVIRONMENT: 'S1' }, { ALLOW_ORDER_SUBMIT: '1' },
    { ALLOW_PROFILE_WRITE: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' }]) {
    assert.throws(() => assertRun(cfg, info, { ...env, ...patch }));
  }
  for (const patch of [{ program: 'other' }, { authSlot: 'second' }, { apiSite: 'co' },
    { cartUrl: new URL('https://stg2.shop.samsung.com/co/cart') }, { sku: 'OTHER' }]) {
    assert.throws(() => assertRun({ ...cfg, ...patch }, info, env));
  }
  assert.throws(() => assertRun(cfg, { ...info, retry: 1 }, env));
});

test('Require distinct configured addresses, registered server identities and empty zero-COP carts', () => {
  const first = 'first@example.invalid';
  const second = 'second@example.invalid';
  const previous = { uid: 'id2', code: 'old' };
  const user = { uid: 'id1', email: first };
  const cart = { code: 'new', totalUnitCount: 0, entries: [], totalPrice: { value: 0, currencyIso: 'COP' } };
  requirePair(second, first);
  assert.throws(() => requirePair(first.toUpperCase(), ' ' + first));
  requireEmpty(user, first, cart, previous);
  assert.throws(() => requireEmpty(user, '', cart, previous));
  for (const patch of [{ uid: 'id2' }, { uid: 'anonymous' }, { email: second }, { uid: first, email: second }]) {
    assert.throws(() => requireEmpty({ ...user, ...patch }, first, cart, previous));
  }
  for (const patch of [{ code: 'old' }, { totalUnitCount: 1 }, { entries: [{}] },
    { totalPrice: { currencyIso: 'COP', value: 1 } }, { totalPrice: { currencyIso: 'USD', value: 0 } }]) {
    assert.throws(() => requireEmpty(user, first, { ...cart, ...patch }, previous));
  }
});

test('Allow one exact item POST for the current account and no cleanup, payment or unrelated writes', () => {
  const writes = cartWrites(sku);
  const request = (path, method = 'POST', quantity = 1, code = sku) => ({
    url: () => api + path, method: () => method, postDataJSON: () => ({ product: { code }, quantity }),
  });
  const entry = '/carts/new/entries';
  assert.equal(writes.allow(request(entry)), false);
  writes.arm('new');
  for (const req of [request('/carts/old/entries'), request(entry, 'DELETE'), request(entry, 'POST', 2),
    request(entry, 'POST', 1, 'OTHER'), request('/orders'), request('/addresses'), request('/carts/new/payment')]) {
    assert.equal(writes.allow(req), false);
  }
  assert.equal(writes.allow(request(entry)), true);
  assert.equal(writes.allow(request(entry)), false);
  writes.arm('other');
  writes.stop();
  assert.equal(writes.allow(request('/carts/current/entries')), false);
});
