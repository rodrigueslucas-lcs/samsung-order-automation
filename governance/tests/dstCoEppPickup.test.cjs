const test = require('node:test');
const assert = require('node:assert/strict');
const { assertPickup, verifySummary } = require('../../utils/dstCoEppPickup.cjs');
const { isReceipt } = require('../../utils/dstEppReceipt.cjs');
const cart = {
  code: 'qa-cart', entries: [{ product: { code: 'TV' }, quantity: 1 }],
  totalPrice: { value: 123000, currencyIso: 'COP' }, pickupItemsQuantity: 1,
  deliveryOrderGroups: [{ deliveryMode: { code: 'co-pickup-9-11' } }],
};

test('CO EPP pickup admission is distinct from the home delivery order', () => {
  const entry = { id: 'SAM-24949', store: 'EPP', market: 'CO', kind: 'store-pickup' };
  assert.equal(isReceipt(entry), true);
  for (const changed of [{ id: 'SAM-24948' }, { market: 'CL' }, { store: 'BASE_STORE' }, { kind: 'home-delivery' }]) {
    assert.equal(isReceipt({ ...entry, ...changed }), false);
  }
});

test('CO pickup preserves the same one-item paid programme cart through Payment and rejects home or mixed modes', () => {
  const code = assertPickup(cart, 'TV');
  assert.equal(assertPickup(cart, 'TV', code), 'qa-cart');
  for (const change of [{ code: 'other' }, { entries: [] }, { entries: [...cart.entries, ...cart.entries] },
    { totalPrice: { value: 123000, currencyIso: 'CLP' } }, { totalPrice: { value: 0, currencyIso: 'COP' } },
    { deliveryMode: { code: 'co-Normal-9-11' } }, { pickupItemsQuantity: 0 },
    { deliveryOrderGroups: [{ deliveryMode: { code: 'unknown' } }] },
    { deliveryOrderGroups: [], pickupItemsQuantity: undefined }]) {
    assert.throws(() => assertPickup({ ...cart, ...change }, 'TV', code), /PICKUP/);
  }
  assert.throws(() => assertPickup(cart, 'OTHER'), /PAID_CART/);
});

test('CO collapsed delivery requires the pickup label and selected store together', () => {
  verifySummary('Recoge entre 8:30 AM y 9:30 AM', 'Casa Samsung');
  for (const [mode, place] of [['Retiro', 'Otro punto'], ['Envío normal', 'Casa Samsung'],
    ['Recoge a domicilio', 'Casa Samsung'], ['', 'Casa Samsung']]) {
    assert.throws(() => verifySummary(mode, place), /COLLAPSED/);
  }
});
