const test = require('node:test');
const assert = require('node:assert/strict');
const { codes, hasBoth, onlyMatch } = require('../../utils/peCurrentPrevious.cjs');
const code = 'PE261216-12345678', old = 'PE261215-87654321';
test('PE history accepts both groups and distinct orders on the chronological list', () => {
  for (const history of [
    { currentOrders:[{code}], previousOrders:[{code:old}] },
    { currentOrders:[{code:code+'_1'},{code:old}] },
  ]) assert.ok(hasBoth([old], history, [code,old],code));
});
test('PE requires causal order, prior order, backend read and both UI entries', () => {
  const history = {currentOrders:[{code},{code:old}]};
  assert.deepEqual(codes({}),[]);
  assert.ok(!hasBoth([old,code],history,[code,old],code));
  assert.ok(!hasBoth([old],{},[code,old],code));
  assert.ok(!hasBoth([old],history,[code],code));
  assert.ok(!hasBoth([old],history,[old],code));
  assert.ok(!onlyMatch([],code));
  assert.ok(!onlyMatch([code,old],code));
  assert.ok(onlyMatch([code+'_1'],code));
});
