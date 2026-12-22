const assert = require('node:assert/strict');
const test = require('node:test');
const { plan } = require('../../utils/samRunner.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { isReceipt } = require('../../utils/dstEppReceipt.cjs');

const allow = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1' };
const debit = 'SAM-24954';
const trade = 'SAM-24937';
const run = (id, opts = {}, ...flags) => plan(['sam', id, '--env=S2', '--headed', ...flags], opts).env;

test('CO EPP debit requires a single direct S2 run and both order permissions', () => {
  const env = run(debit, allow);
  assert.equal(env.TEST_STORE, 'EPP');
  assert.equal(env.TEST_MARKET, 'CO');
  assert.equal(env.DST_DIRECT_ORDER_ID, debit);
  assert.equal(env.DST_DIRECT_TRADE_ID, '');
  assert.ok(env.EPP_RUN_ID);
  assert.notEqual(env.EPP_RUN_ID, run(debit, allow).EPP_RUN_ID);
  for (const key of Object.keys(allow)) {
    assert.equal(run(debit, { ...allow, [key]: '0' }).ALLOW_PAYMENT_SUBMIT, '0');
  }
  for (const kind of ['credit-card', 'order-confirmation', 'trade-in']) {
    assert.equal(isReceipt({ id: debit, store: 'EPP', market: 'CO', kind }), false);
  }
});

test('CO EPP trade-in never submits and no discovery or suite inherits a direct grant', () => {
  const env = run(trade, allow);
  assert.equal(env.DST_DIRECT_TRADE_ID, trade);
  assert.equal(env.TEST_STORE, 'EPP');
  assert.equal(env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
  assert.equal(env.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(env.ALLOW_ORDER_SUBMIT, '0');
  for (const id of [debit, trade]) {
    const src = { ...allow, DST_DIRECT_TRADE_ID: trade, DST_DIRECT_ORDER_ID: debit, DST_ENVIRONMENT: 'S2' };
    const group = executionPlan(['CO', '--store', 'EPP', '--priority', 'P2', '--ids', id], src);
    for (const child of [group.childEnv, run(id, src, '--list')]) {
      assert.equal(child.DST_DIRECT_TRADE_ID, '');
      assert.equal(child.DST_DIRECT_ORDER_ID, '');
      assert.equal(child.ALLOW_PAYMENT_SUBMIT, '0');
      assert.equal(child.EPP_RUN_ID, undefined);
    }
  }
});
