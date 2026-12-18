const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchesAddress, verifyDestination } = require('../../utils/clDstEppDelivery.cjs');

const address = { street: 'QA Prueba', number: '123', commune: 'Alhué', region: 'Metropolitana' };
const deliveryAddress = { line1: '123', line2: 'QA Prueba', town: 'Alhué', country: { isocode: 'CL' } };
const cart = { deliveryAddress, deliveryMode: { code: 'standard' } };

test('CL EPP collapsed destination checks every address component without partial numbers', () => {
  const text = '123, QA PRUEBA, Alhue, Metropolitana de Santiago, Chile';
  assert.equal(matchesAddress(text, address), true);
  for (const value of ['123', 'QA PRUEBA', 'Alhue', 'Metropolitana']) {
    assert.equal(matchesAddress(text.replace(value, value + '5'), address), false);
  }
});

test('CL EPP rejects pickup, wrong destination and missing mode before payment', () => {
  verifyDestination(cart, address);
  for (const change of [{ deliveryMode: { code: 'cl-pickup' } }, { deliveryMode: null }, { pickupStore: {} },
    ...[{ line1: '124' }, { line2: 'Other' }, { town: 'Other' }, { country: { isocode: 'PE' } }]
      .map(fields => ({ deliveryAddress: { ...deliveryAddress, ...fields } }))]) {
    assert.throws(() => verifyDestination({ ...cart, ...change }, address), /MISMATCH|NOT_PERSISTED|NOT_PROVEN/);
  }
});
