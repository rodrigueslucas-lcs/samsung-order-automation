const { test } = require('node:test');
const assert = require('node:assert/strict');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { assertReceiptRun, isFollowup, isReceipt } = require('../../utils/dstEppReceipt.cjs');
const { getEppConfig } = require('../../config/markets/epp');
const cases = require('../dst-static-expansion.json').cases.filter(row => isFollowup(row.id));

test('Only the eight market-owned EPP mail and tracking cases qualify', () => {
  assert.equal(cases.length, 8);
  for (const market of ['CO', 'MX', 'PE', 'CL']) {
    assert.deepEqual(cases.filter(row => row.market === market).map(row => row.kind).sort(), ['order-email', 'track-order']);
  }
  for (const row of cases) {
    assert.equal(isReceipt(row), true);
    assert.equal(isReceipt({ ...row, store: 'BASE_STORE' }), false);
    assert.equal(isReceipt({ ...row, kind: 'review-order' }), false);
  }
});
for (const { market, id, kind } of cases) {
  test(id + ' single-run S2 receipt and checkout permissions', () => {
    const env = { ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1', VALIDATE_ORDER_EMAIL: '1', DST_ENVIRONMENT: 'S2' };
    const plan = (change, directId = id, args = []) => executionPlan(
      [market, '--store', 'EPP', '--priority', 'P2', '--ids', id, ...args], { ...env, ...change }, { directId });
    const cfg = getEppConfig(market, { ENVIRONMENT: 'S2' });
    const info = { title: id + ' followup' };
    const { childEnv, submit } = plan({});
    assert.equal(submit, true);
    assertReceiptRun(info, cfg, id, childEnv);
    for (const run of [plan({}, ''), plan({}, id, ['--list']), plan({ ALLOW_PAYMENT_SUBMIT: '0' }),
      plan({ DST_ENVIRONMENT: 'S1' }), plan({ ALLOW_ORDER_SUBMIT: '0' })]) {
      assert.equal(run.submit, false);
      assert.equal(run.childEnv.EPP_RUN_ID, undefined);
    }
    assert.equal(plan({ VALIDATE_ORDER_EMAIL: '0' }).submit, kind === 'track-order');
    if (kind === 'order-email') {
      assert.throws(() => assertReceiptRun(info, cfg, id, { ...childEnv, VALIDATE_ORDER_EMAIL: '0' }), /DIRECT_S2/);
    }
  });
}
