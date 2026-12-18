const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyHomeDelivery } = require('../../utils/peDstEppDelivery.cjs');

const entered = { street: 'Test Street', number: '12', district: 'Distrito', province: 'Provincia', department: 'Región' };
const summary = 'TEST   STREET 12, DISTRITO, PROVINCIA, REGION';
const cart = { deliveryAddress: { line1: entered.street, line2: entered.number },
  deliveryOrderGroups: [{ deliveryMode: { code: 'standard' } }] };

test('PE EPP requires all five shipping fields in the collapsed delivery summary', () => {
  verifyHomeDelivery(cart, summary, entered);
  for (const part of ['STREET', '12', 'DISTRITO', 'PROVINCIA', 'REGION']) {
    assert.throws(() => verifyHomeDelivery(cart, summary.replace(part, part + '0'), entered), /MISMATCH/);
  }
  assert.throws(() => verifyHomeDelivery(cart, summary, { ...entered, department: '' }), /MISMATCH/);
});

test('PE EPP rejects a different server address and pickup even when the displayed address matches', () => {
  const other = { ...cart.deliveryAddress, line2: '120' };
  assert.throws(() => verifyHomeDelivery({ ...cart, deliveryAddress: other }, summary, entered), /NOT_PERSISTED/);
  for (const delta of [{ pickupItemsQuantity: 1 }, { deliveryOrderGroups: [] },
    { deliveryMode: { code: 'pickup' } }, { deliveryOrderGroups: [{ deliveryMode: { code: 'collect' } }] }]) {
    assert.throws(() => verifyHomeDelivery({ ...cart, ...delta }, summary, entered), /HOME_DELIVERY_NOT_PROVEN/);
  }
});
