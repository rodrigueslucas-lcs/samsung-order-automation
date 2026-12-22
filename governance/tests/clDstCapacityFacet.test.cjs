const test = require('node:test');
const assert = require('node:assert/strict');
const { selectCapacity, matchesSelection } = require('../../flows/cl/dstCapacityFacet.cjs');

const before = {
  count: 25, checked: false, left: true, selected: [],
  available: ['723 L', '711 L', '608 L', '348 L', '339 L'],
  capacities: ['554 L', '339 L', '719 L'],
  skus: ['RB50DG6020S9ZS', 'RB33J3230SA/ZS', 'RF27CG5410B1ZS'],
};
const selected = { capacity: '339 L', sku: 'RB33J3230SA/ZS', initial: 25 };
const filtered = {
  count: 1, checked: true, capacity: '339 L', selected: ['339 L'],
  capacities: ['339 L'], skus: ['RB33J3230SA/ZS'],
};

test('CL chooses the numerically smallest enabled capacity with a visible SKU before the click', () => {
  assert.deepEqual(selectCapacity(before), selected);
  assert.deepEqual(selectCapacity({ ...before, available: ['554 L', '339 L'] }), selected);
  assert.deepEqual(selectCapacity({ ...before, available: ['339 L', '554 L'] }), selected);
  assert.equal(matchesSelection(selected, filtered), true);
});

test('CL rejects ambiguous or unsupported choices and never reselects from a filtered page', () => {
  for (const delta of [
    { selected: ['723 L'] }, { checked: true }, { left: false }, { count: 1 },
    { available: ['723 L'] }, { available: ['339 L', '339 L'] }, { skus: [] },
  ]) assert.equal(selectCapacity({ ...before, ...delta }), null);
});

test('CL still rejects the native 723 L defect and incomplete, unrelated or mixed results', () => {
  assert.equal(matchesSelection({ capacity: '723 L', sku: 'RF27CG5410B1ZS', initial: 25 }, {
    count: 1, capacity: '723 L', checked: true, selected: ['723 L'],
    capacities: ['719 L'], skus: ['RF27CG5410B1ZS'],
  }), false);
  for (const delta of [
    { skus: ['OTHER'] }, { checked: false }, { count: 0 }, { count: 2 }, { count: 25 },
    { selected: ['339 L', '723 L'] }, { capacities: [undefined] },
    { count: 2, capacities: ['339 L', '719 L'], skus: [selected.sku, 'OTHER'] },
  ]) assert.equal(matchesSelection(selected, { ...filtered, ...delta }), false);
});
