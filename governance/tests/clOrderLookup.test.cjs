const test = require('node:test');
const assert = require('node:assert/strict');
const { visibleIds, previousOrders, showsCurrentAndPrevious } = require('../../flows/cl/clOrderLookup.cjs');

const base = 'CL261217-12345678';
const last = base + '_12';
const current = base + '_261217145451989';

test('CL history preserves distinct suffixes and ignores unrelated markets', () => {
  assert.deepEqual(visibleIds(['Pedido ' + base, last, current, last, 'MX261217-12345678']), [base, last, current]);
  assert.deepEqual(previousOrders([base, last, current], new Set([last])), [last]);
  assert.deepEqual(previousOrders([base, last], new Set([current])), []);
});

test('CL order lookup requires the new exact ID and a separate baseline order', () => {
  assert.equal(showsCurrentAndPrevious([current, last], current, [last]), true);
  assert.equal(showsCurrentAndPrevious([base, last], current, [last]), false);
  assert.equal(showsCurrentAndPrevious([current, last], current, [base]), false);
  assert.equal(showsCurrentAndPrevious([current, last], current, [last, current]), false);
  assert.equal(showsCurrentAndPrevious([current], current, [last]), false);
});
