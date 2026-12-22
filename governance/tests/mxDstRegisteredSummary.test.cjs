const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { acquireForSam } = require('../../scripts/run-sam.cjs');
const { getMxConfig } = require('../../utils/mxConfig');
const summary = require('../../utils/mxDstRegisteredSummary.cjs');

const sku = 'SM-S936BDBMLTM';
const { id, current } = summary;
const direct = ['sam', id, '--env=S2'];
const registered = { DST_MX_SUMMARY_IDENTITY: 'registered' };
const empty = { code: 'original', entries: [], totalItems: 0 };
const item = { quantity: 1, product: { code: sku } };
const full = { ...empty, totalItems: 1, entries: [item], totalPrice: { currencyIso: 'MXN', value: 400 } };

test('SAM-24973 stays guest by default and requires an exclusive MX market lease when registered', () => {
  const guest = plan(direct, { DST_DIRECT_MX_SUMMARY_ID: id });
  assert.equal(guest.env.DST_MX_SUMMARY_IDENTITY, 'guest');
  assert.equal(guest.env.DST_DIRECT_MX_SUMMARY_ID, undefined);
  for (const args of [[...direct, '--list'], ['sam','SAM-24978','--env=S2'], ['dst','--market=mx','--env=S2']]) {
    const run = plan(args, { ...registered, DST_DIRECT_MX_SUMMARY_ID: id });
    assert.equal(run.env.DST_DIRECT_MX_SUMMARY_ID, undefined);
    assert.equal(run.env.DST_MX_SUMMARY_IDENTITY, undefined);
  }
  for (const args of [['sam', id], ['sam', id, '--env=S1'], [...direct,'--debug']]) {
    assert.throws(() => plan(args, registered), /Registered MX summary/);
  }
  for (const key of ['MX_AUTH_SLOT','CI','JENKINS_URL','AUTH_MARKET_LEASE','ALLOW_PAYMENT_SUBMIT',
    'ALLOW_ORDER_SUBMIT','ALLOW_REWARDS_REDEEM','ALLOW_PROFILE_WRITE','ALLOW_CRONJOB_RUN']) {
    assert.throws(() => plan(direct, { ...registered, [key]: key === 'MX_AUTH_SLOT' ? 'second' : '1' }), /Registered MX summary/);
  }
  const run = plan(direct, registered);
  assert.equal(run.env.DST_DIRECT_MX_SUMMARY_ID, id);
  const busy = Object.assign(Error('busy'), { code: 'AUTH_BUSY', keepAlive: true });
  assert.throws(() => acquireForSam(run, {
    acquire(market, environment, options) {
      assert.deepEqual([market, environment, options], ['mx', 'S2', undefined]);
      throw busy;
    }, waitMs: 0,
  }), { code: 'AUTH_BUSY' });
});

test('Only a nonfinancial first attempt on S2 FIRST may load the registered cart', () => {
  const env = { ...plan(direct, registered).env, AUTH_MARKET_LEASE: 'market',
    AUTH_MARKET_LEASE_ENVIRONMENT: 'S2', AUTH_MARKET_LEASE_MARKET: 'mx' };
  const cfg = getMxConfig({ ...env, MX_QST_SKU: sku });
  const info = { title: id + ' cart' };
  summary.assertRun(info, cfg, env);
  for (const patch of [{ AUTH_MARKET_LEASE: '' }, { AUTH_MARKET_LEASE_MARKET: 'cl' }, { TEST_STORE: 'EPP' },
    { MX_AUTH_SLOT: 'second' }, { MX_AUTH_AUTO_RENEW: '1' }, { ALLOW_ORDER_SUBMIT: '1' },
    { DST_DIRECT_MX_SUMMARY_ID: '' }, { PW_TRACE: '1' }, { CI: '1' }]) {
    assert.throws(() => summary.assertRun(info, cfg, { ...env, ...patch }), /BLOCKED/);
  }
  assert.throws(() => summary.assertRun({ ...info, retry: 1 }, cfg, env), /BLOCKED/);
  assert.throws(() => summary.assertRun(info, { ...cfg, cartUrl: cfg.pdpUrl }, env), /BLOCKED/);
});

test('Preserve any occupied, ambiguous, manually discounted or foreign registered cart', () => {
  assert.equal(summary.cartAction(empty, sku), 'ADD');
  assert.equal(summary.cartAction(full, sku), 'READ');
  assert.equal(summary.cartAction(full, sku, empty.code), 'READ');
  assert.throws(() => summary.cartAction(empty, sku, empty.code));
  assert.throws(() => summary.cartAction(full, sku, 'other'));
  assert.throws(() => summary.cartAction(full, 'OTHER'));
  for (const cart of [{ ...empty, code: '' }, { ...empty, totalItems: 1 }, { ...full, hasTradeIn: true },
    { ...full, entries: [{ ...item, quantity: 2 }] }, { ...full, entries: [{ ...item, giveAway: true }] },
    { ...full, entries: [item, item], totalItems: 2 }, { ...full, appliedVouchers: [{}] }]) {
    assert.throws(() => summary.cartAction(cart, sku), /PRESERVED/);
  }
});

test('No checkout, profile, payment, cart reset, second add or foreign mutation', () => {
  const url = current + '/carts/original/entries';
  const request = (path, method = 'POST', quantity = 1, code = sku) => ({
    method: () => method, url: () => path, postDataJSON: () => ({ product: { code }, quantity }),
  });
  const req = request(url);
  const gate = summary.guard(sku);
  gate.arm(empty);
  assert.ok(gate.allow(req));
  assert.ok(gate.matches({ request: () => req }));
  assert.equal(gate.matches({ request: () => request(url) }), false);
  gate.verify();
  assert.equal(gate.allow(req), false);
  assert.throws(() => gate.verify());
  assert.throws(() => summary.guard(sku).arm(full));
  for (const blocked of [request(url + '/0', 'DELETE'), request(url, 'PUT'), request(current + '/addresses'),
    request(current + '/orders'), request(current + '/payments'), request(current + '/checkout', 'GET'),
    request(url.replace('original', 'other')), request(url.replace('/mx/', '/co/')),
    request(url, 'POST', 2), request(url, 'POST', 1, 'OTHER')]) {
    const other = summary.guard(sku);
    other.arm(empty);
    assert.equal(other.allow(blocked), false);
    assert.throws(() => other.verify());
  }
});
