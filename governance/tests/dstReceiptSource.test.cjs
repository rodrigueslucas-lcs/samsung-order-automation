const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scope, priorOrder, recipient } = require('../../utils/dstReceiptSource.cjs');
const id = 'SAM-24827', run = '1797495286261-98180', order = 'CL000000-00000001';

test('only the original single failed email case with proof of creation may be reconciled', () => {
  const row = {market:'CL', zephyrId:id, suite:'DST', store:'BASE_STORE', environment:'S2',
    result:'failed', createdInThisExecution:true, orderCode:order};
  assert.equal(priorOrder(id, run, [row]), order);
  for (const field of Object.keys(row)) assert.throws(() => priorOrder(id, run, [{...row,[field]:null}]));
  assert.throws(() => priorOrder(id, run, [row,row]));
  assert.throws(() => scope(id,'../' + run));
  assert.throws(() => scope('SAM-24829', run));
});

test('recipient cannot be reused from an unrelated order or another market', () => {
  const entry = {id, market:'CL', order, inbox:'cl-' + 'a'.repeat(20)};
  assert.equal(recipient(id, run, order, entry), entry.inbox);
  for (const field of Object.keys(entry)) assert.throws(() => recipient(id, run, order, {...entry,[field]:null}));
  assert.throws(() => recipient(id, run, order, {...entry,inbox:'pe-' + 'a'.repeat(20)}));
});

test('receipt worker suppresses mailbox page snapshots even on direct config invocation', () => {
  const { execFileSync } = require('node:child_process');
  const config = require.resolve('../../scripts/reconcile-dst-receipt.cjs');
  const flags = execFileSync(process.execPath, ['-e', `
    const { use } = require(process.argv[1]);
    console.log(JSON.stringify([process.env.PLAYWRIGHT_NO_COPY_PROMPT, use.trace, use.video, use.screenshot]));
  `, config], { encoding:'utf8', env:{ ...process.env, PLAYWRIGHT_NO_COPY_PROMPT:'' } });
  assert.deepEqual(JSON.parse(flags), ['1', 'off', 'off', 'off']);
});
