const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyStandard } = require('../../utils/dstCoEppDelivery.cjs');

test('CO EPP matches the same persisted home address and standard service before and after collapse', () => {
  const address = { id: 'a', line1: 'Calle QA', line2: '34-56' };
  const mode = { code: 'co-Normal-9-11' };
  const cart = { deliveryAddress: address, deliveryOrderGroups: [{ deliveryMode: mode }] };
  const text = 'Calle QA # 34-56';
  verifyStandard(cart, address, text);
  assert.throws(() => verifyStandard(cart, address, 'Calle QA'), /VISIBLE_ADDRESS/);
  assert.throws(() => verifyStandard(cart, { ...address, id: 'b' }, text), /NOT_PERSISTED/);
  assert.throws(() => verifyStandard(cart, { ...address, id: '' }, text), /SAVED_ADDRESS/);
  for (const change of [{ pickupStore: {} }, { deliveryMode: { code: 'scheduled' } },
    { deliveryOrderGroups: [] }, { deliveryMode: { ...mode, pickup: true } }]) {
    assert.throws(() => verifyStandard({ ...cart, ...change }, address, text));
  }
});
