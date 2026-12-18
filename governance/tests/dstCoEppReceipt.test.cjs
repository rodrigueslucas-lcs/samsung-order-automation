const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { getEppConfig } = require('../../config/markets/epp');
const { requireCoReceipt, assertEmptyCart, confirmedCoReceipt } = require('../../flows/co/dstEppReceipt.cjs');
const blank = { confirmedEppOrderForRun: () => null, pendingEppOrderAttempt: () => null };

for (const id of ['SAM-24928', 'SAM-24948', 'SAM-24949', 'SAM-24955', 'SAM-24957']) {
  test(id + ' requires direct S2 CO EPP, an approved programme fixture and a fresh order journal', () => {
    const flags = { ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' };
    const run = plan(['sam', id, '--env=S2'], flags);
    const info = { title: id + ' @dst', retry: 0, repeatEachIndex: 0 };
    const cfg = getEppConfig('CO', run.env);
    requireCoReceipt(info, cfg, id, run.env, blank);
    for (const change of [{ ALLOW_ORDER_SUBMIT: '0' }, { TEST_STORE: 'BASE_STORE' }, { EPP_RUN_ID: '' },
      { EPP_RESUME_PENDING_ORDER: '1' }, { DST_DIRECT_ORDER_ID: 'SAM-24953' }]) {
      assert.throws(() => requireCoReceipt(info, cfg, id, { ...run.env, ...change }, blank), /DIRECT_S2/);
    }
    assert.throws(() => requireCoReceipt(info, { ...cfg, sku: 'OTHER' }, id, run.env, blank), /PRODUCT_REQUIRED/);
    for (const key of Object.keys(blank)) {
      assert.throws(() => requireCoReceipt(info, cfg, id, run.env, { ...blank, [key]: () => ({}) }), /EXISTING_OR_PENDING/);
    }
  });
}

test('CO EPP preserves any unproven or populated cart', () => {
  assertEmptyCart({ entries: [], totalUnitCount: 0 });
  for (const cart of [null, {}, { entries: [], totalUnitCount: 1 }, { entries: [{}], totalUnitCount: 0 }]) {
    assert.throws(() => assertEmptyCart(cart), /proven empty cart/);
  }
});

test('CO EPP accepts only the current confirmed sandbox card order', () => {
  const record = { market: 'CO', environment: 'S2', runId: 'current', kind: 'card',
    orderCode: 'CO261218-12345678_7', status: 'CONFIRMED' };
  const read = change => confirmedCoReceipt({}, 'current', { confirmedEppOrderForRun: () => ({ ...record, ...change }) });
  assert.equal(read({}), record.orderCode);
  for (const change of [{ status: 'OBSERVED_ORDER' }, { runId: 'older' }, { kind: 'cash' },
    { orderCode: 'PE261218-12345678' }, { market: 'MX' }, { environment: 'S1' }]) {
    assert.throws(() => read(change), /CURRENT_ORDER_REQUIRED/);
  }
});
