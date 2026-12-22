const test = require('node:test');
const assert = require('node:assert/strict');
const { matchesCartUnits } = require('../../utils/dstEppCartCount.cjs');

test('EPP distinguishes line count from units and checks both against the actual cart', () => {
  const cart = { totalItems: 1, entries: [{ quantity: 2 }] };
  assert.equal(matchesCartUnits(cart, 2), true);
  assert.equal(matchesCartUnits(cart, 1), false);
  assert.equal(matchesCartUnits({ ...cart, totalUnitCount: 2 }, 2), true);
  assert.equal(matchesCartUnits({ ...cart, totalUnitCount: 1 }, 2), false);
  assert.equal(matchesCartUnits({ ...cart, totalItems: 2 }, 2), false);
  assert.equal(matchesCartUnits({ entries: [], totalItems: 0 }, 0), true);
  assert.equal(matchesCartUnits({ entries: [], totalUnitCount: 0 }, 0), true);
});

test('empty-cart checks reject absent, malformed, inconsistent or non-empty models', () => {
  for (const cart of [null, {}, { totalItems: 0 }, { entries: [] }, { entries: [], totalItems: '0' },
    { entries: [], totalItems: 0, totalUnitCount: null }, { entries: [], totalItems: 1, totalUnitCount: 0 },
    ...[0, 1, -1, '0', null, undefined, 0.2].map(quantity => ({ entries: [{ quantity }], totalItems: 1 }))]) {
    assert.equal(matchesCartUnits(cart, 0), false);
  }
});
