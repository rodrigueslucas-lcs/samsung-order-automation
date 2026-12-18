const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const fs = require('node:fs');
const { watchAddressReads } = require('../../utils/dstAddressContracts.cjs');
const { submissionHold } = require('../../utils/qstSubmissionHold.cjs');

test('only the correlated MX S2 Cash attempt is recognized as a retained blocker', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mx-cash-'));
  const env = { AUTH_COORDINATION_DIR: path.join(dir, 'leases') };
  const file = path.join(dir, 'QstSubmissionHolds', 'S2-MX-SAM-25005.json');
  const hold = submissionHold('MX', 'S2', 'SAM-25005', env);
  assert.equal(hold.hasRetainedMxCashAttempt(), false);
  fs.mkdirSync(path.dirname(file));
  t.after(() => { fs.unlinkSync(file); fs.rmdirSync(path.dirname(file)); fs.rmdirSync(dir); });
  const prior = { market: 'MX', environment: 'S2', id: 'SAM-25005', source: 'MX_S2_CASH_601_UNRECONCILED',
    startedAt: '2026-12-15T13:26:04.102Z', attempt: require('node:crypto').randomUUID() };
  for (const change of [{}, { startedAt: 'later' }, { attempt: '' }, { source: '601' },
    { id: 'SAM-25004' }, { market: 'PE' }, { environment: 'S1' }, { extra: true }]) {
    const state = JSON.stringify({ ...prior, ...change });
    fs.writeFileSync(file, state);
    assert.equal(hold.hasRetainedMxCashAttempt(), Object.keys(change).length === 0);
    assert.throws(hold.assertClear, /reconciliation/);
    assert.throws(hold.begin, /reconciliation/);
    assert.equal(fs.readFileSync(file, 'utf8'), state);
  }
  fs.writeFileSync(file, '{');
  assert.throws(hold.hasRetainedMxCashAttempt, SyntaxError);
});

for (const [market, id, key, type] of [
  ['CL', 'SAM-24813', 'addresses', 'NullPointerError'],
  ['CO', 'SAM-24910', 'cart', 'JaloObjectNoLongerValidError'],
]) {
  test(id + ' only repeats a matching S2 native GET and requires successful readback', async () => {
    const config = { environment: 'S2', baseUrl: 'https://stg2.shop.samsung.com/' + market.toLowerCase() + '/' };
    for (const [suite, status, reason, second] of [
      ['QST', 400, type, 200], ['QST', 400, type, 400], ['QST', 400, 'different'],
      ['QST', 401, type], ['DST', 400, type],
    ]) {
      const page = new EventEmitter();
      const reads = watchAddressReads(page, config, { market, id, suite, store: 'BASE_STORE' });
      const request = { method: () => 'GET', url: () => reads.scope.api + (key === 'cart' ? 'carts/current' : 'addresses') };
      page.emit('request', request);
      let attempts = 0;
      page.context = () => ({ request: { fetch: async (req, options) => {
        assert.equal(req, request);
        assert.equal(options.method, 'GET');
        const code = ++attempts === 1 ? status : second;
        return { url: request.url, status: () => code, json: async () => code === 200 ? { ok: true } :
          { errors: [{ type: reason, message: 'The application has encountered an error' }] } };
      } } });
      if (second === 200) assert.deepEqual(await reads.read(key), { ok: true });
      else await assert.rejects(reads.read(key), /READ_REJECTED/);
      assert.equal(attempts, second ? 2 : 1);
      reads.stop();
    }
  });
}

test('CO #22 can be reported as a retained blocker without releasing or generalizing the hold', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'co-hold-'));
  const env = { AUTH_COORDINATION_DIR: path.join(dir, 'leases') };
  const file = path.join(dir, 'QstSubmissionHolds', 'S2-CO-SAM-24912.json');
  const hold = submissionHold('CO', 'S2', 'SAM-24912', env);
  assert.equal(hold.hasRetainedCo22Attempt(), false);
  fs.mkdirSync(path.dirname(file));
  t.after(() => { fs.unlinkSync(file); fs.rmdirSync(path.dirname(file)); fs.rmdirSync(dir); });
  const prior = { market: 'CO', environment: 'S2', id: 'SAM-24912', source: 'CO22-response-lost', registeredAt: '2026-12-16T12:40:24.920Z' };
  for (const change of [{}, { registeredAt: 'other' }, { attempt: 'new' }, { source: 'other' }, { market: 'PE' }]) {
    fs.writeFileSync(file, JSON.stringify({ ...prior, ...change }));
    assert.equal(hold.hasRetainedCo22Attempt(), Object.keys(change).length === 0);
    assert.throws(hold.assertClear, /reconciliation/);
    assert.throws(hold.begin, /reconciliation/);
  }
});
