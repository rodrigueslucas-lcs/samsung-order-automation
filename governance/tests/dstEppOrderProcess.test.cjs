const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { getEppConfig } = require('../../config/markets/epp');
const { plan } = require('../../utils/samRunner.cjs');
const { requireOrderProcess, shippingWindow, verifyShipping } = require('../../utils/dstEppOrderProcess.cjs');

const url = 'https://backoffice.cnmzsgcaar-samsunge12-s2-public.model-t.cc.commerce.ondemand.com/backoffice/';
const flags = { EPP_BACKOFFICE_URL: url, ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' };
const markets = { CL: 'SAM-24870', CO: 'SAM-24959', MX: 'SAM-25051', PE: 'SAM-25144' };

test('Payment prerequisites raise short timeouts without shrinking the BO budget or overriding unlimited runs', async () => {
  const source = fs.readFileSync(require.resolve('../../flows/eppPaymentPrerequisites.js'), 'utf8')
    .replace(/^import .*$/gm, '').replace(/export /g, '');
  for (const timeout of [0, 30000, 420000, 1500000]) {
    let budget = timeout;
    const run = vm.runInNewContext(source + '\nrunEppPaymentPrerequisiteCase;', {
      test: { info: () => ({ timeout }), setTimeout: ms => { budget = ms; } },
      attempts: { pendingEppOrderAttempt: () => { throw Error('stop before checkout'); } },
    });
    await assert.rejects(run({}, {}, {}), /stop before checkout/);
    assert.equal(budget, timeout === 30000 ? 420000 : timeout);
  }
});
for (const [market, id] of Object.entries(markets)) {
  test(id + ' requires the direct order runner and an explicit verified S2 BackOffice target', () => {
    const { env } = plan(['sam', id, '--env=S2'], flags);
    const cfg = getEppConfig(market, env);
    const info = { title: id + ' @dst' };
    assert.equal(requireOrderProcess(info, cfg, id, env), url);
    for (const change of [{ EPP_BACKOFFICE_URL: '' }, { BACKOFFICE_ENV: 's1' },
      { BACKOFFICE_URL: url + '?other' }, { EPP_BACKOFFICE_URL: url.replace('-s2-', '-s1-') },
      { EPP_BACKOFFICE_URL: url.replace('https:', 'http:') }, { EPP_RUN_ID: '' },
      { ALLOW_PAYMENT_SUBMIT: '0' }, { ALLOW_ORDER_SUBMIT: '0' }, { EPP_RESUME_PENDING_ORDER: '1' }]) {
      assert.throws(() => requireOrderProcess(info, cfg, id, { ...env, ...change }), /BLOCKED/);
    }
    assert.throws(() => requireOrderProcess({ ...info, retry: 1 }, cfg, id, env), /BLOCKED/);
  });
}

const record = { orderCode: 'CL261218-12345678_1', status: 'CONFIRMED', runId: 'current',
  market: 'CL', environment: 'S2', kind: 'card', at: new Date(1000).toISOString() };
const scope = shippingWindow(record, 'CL', 'current', 900, 11000);

test('Only the fresh same-run confirmed card order may enter the BO search', () => {
  assert.deepEqual(scope, { orderCode: record.orderCode, from: 311000, until: 601000 });
  for (const change of [{ orderCode: 'CO261218-12345678' }, { market: 'PE' }, { kind: 'cash' },
    { status: 'OBSERVED_ORDER' }, { runId: 'old' }, { environment: 'S1' }, { at: 'bad' },
    { at: new Date(899).toISOString() }, { at: new Date(11001).toISOString() }]) {
    assert.throws(() => shippingWindow({ ...record, ...change }, 'CL', 'current', 900, 11000), /CURRENT_CONFIRMATION/);
  }
});

function clock() {
  let time = 11000;
  return { now: () => time, wait: async ms => { time += ms; } };
}

test('BO schedules the first and follow-up checks and records each observation', async () => {
  const observations = [];
  const observed = await verifyShipping(scope, async code => {
    assert.equal(code, record.orderCode);
    return observations.length ? 'SHIPPING_REQUESTED' : 'TEMPORARY';
  }, event => observations.push(event), clock());
  assert.equal(observed, 'SHIPPING_REQUESTED');
  assert.deepEqual(observations.map(event => event.at), [311000, 601000]);
});

test('Shipping Requested must be exact. Payment success alone is insufficient', async () => {
  for (const status of ['TEMPORARY', 'Not Shipping Requested', 'Shipped']) {
    await assert.rejects(verifyShipping(scope, async () => status, () => {}, clock()), /NOT_OBSERVED/);
  }
});

test('A late BO response, delayed confirmation or scheduler cannot invalidate Shipping Requested', async () => {
  const time = clock();
  assert.equal(await verifyShipping(scope, async () => {
    await time.wait(290001);
    return 'Shipping Requested';
  }, () => {}, time), 'Shipping Requested');
  assert.equal(await verifyShipping({ ...scope, from: scope.until + 1 },
    async () => 'Shipping Requested', () => {}, clock()), 'Shipping Requested');
  const statuses = ['Payment Captured', 'Order Split', 'Shipping Requested'];
  const times = [];
  await verifyShipping(scope, async () => statuses.shift(), event => times.push(event.at), clock());
  assert.ok(times[2] > scope.until);
});
