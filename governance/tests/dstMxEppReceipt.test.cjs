const { test } = require('node:test');
const assert = require('node:assert/strict');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { assertReceiptRun, isReceipt } = require('../../utils/dstEppReceipt.cjs');
const { getEppConfig } = require('../../config/markets/epp');

const grants = { DST_ENVIRONMENT: 'S2', ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1', EPP_RUN_ID: 'prior' };
const id = 'SAM-25047';
const plan = (ids, env, directId, ...extra) =>
  executionPlan(['MX', '--store', 'EPP', '--priority', 'P2', '--ids', ids, ...extra], env, { directId });

test('DST EPP receipts only grant direct S2 submissions for the exact scope', () => {
  for (const run of [
    plan(id, grants), plan(id, grants, id, '--list'), plan(id, grants, 'SAM-25049'),
    plan(id + ',SAM-25049', grants, id), plan(id, { ...grants, DST_ENVIRONMENT: 'S1' }, id),
    plan(id, { ...grants, ALLOW_PAYMENT_SUBMIT: '0' }, id), plan(id, { ...grants, ALLOW_ORDER_SUBMIT: '0' }, id),
    plan('SAM-25024', grants, 'SAM-25024'),
  ]) {
    assert.equal(run.submit, false);
    assert.equal(run.childEnv.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(run.childEnv.ALLOW_PAYMENT_SUBMIT, '0');
    assert.equal(run.childEnv.EPP_RUN_ID, undefined);
  }
  const first = plan(id, grants, id);
  assert.equal(first.submit, true);
  assert.notEqual(first.childEnv.EPP_RUN_ID, plan(id, grants, id).childEnv.EPP_RUN_ID);
  assert.equal(isReceipt({ ...first.cases[0], market: 'CO' }), false);
  assert.equal(isReceipt({ ...first.cases[0], kind: 'review-order' }), false);
});

test('DST EPP proof rejects retries, pending recovery, cross-program routes and stale identities', () => {
  for (const entry of require('../dst-static-expansion.json').cases.filter(isReceipt)) {
    const { market, id } = entry;
    const cfg = getEppConfig(market, { ENVIRONMENT: 'S2' });
    const info = { title: id + ' receipt' };
    const { childEnv } = executionPlan([market, '--store', 'EPP', '--priority', 'P2', '--ids', id], { ...grants, VALIDATE_ORDER_EMAIL: '1' }, { directId: id });
    assertReceiptRun(info, cfg, id, childEnv);
    for (const [i, c, e] of [
      [{ retry: 1 }], [{ repeatEachIndex: 1 }], [{ title: 'unrelated' }],
      [{}, { authSlot: 'second' }], [{}, { cartUrl: new URL('https://example.org/cart') }],
      [{}, { program: 'unapproved' }], [{}, {}, { EPP_RESUME_PENDING_ORDER: '1' }],
      [{}, {}, { EPP_RUN_ID: 'prior' }], [{}, {}, { TEST_SUITE: 'QST' }],
    ]) {
      assert.throws(() => assertReceiptRun({ ...info, ...i }, { ...cfg, ...c }, id, { ...childEnv, ...e }), /DIRECT_S2/);
    }
  }
});
