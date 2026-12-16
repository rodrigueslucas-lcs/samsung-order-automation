const test = require('node:test');
const assert = require('node:assert/strict');
const { retryBusyRename } = require('../WindowsAllureReporter.cjs');

test('only a busy rename is retried, with a bounded delay and the original fatal error', () => {
  const busy = Object.assign(new Error('locked'), { code: 'EBUSY', syscall: 'rename' });
  const delays = [];
  assert.equal(retryBusyRename(() => { if (!delays.length) throw busy; return 'written'; }, ms => delays.push(ms)), 'written');
  assert.deepEqual(delays, [50]);
  let count = 0;
  assert.throws(() => retryBusyRename(() => { count++; throw busy; }, () => {}), e => e === busy);
  assert.equal(count, 5);
  for (const e of [{code:'EBUSY',syscall:'read'}, {code:'ENOENT',syscall:'rename'}])
    assert.throws(() => retryBusyRename(() => { throw e; }, assert.fail), err => err === e);
});
