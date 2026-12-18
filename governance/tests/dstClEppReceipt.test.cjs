const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assertCart, confirmedOrder, reviewLabel } = require('../../utils/clDstEppReceipt.cjs');

const line = { product: { code: 'sku' }, quantity: 1 };
const cart = { code: 'cart', entries: [line], totalItems: 1, totalPrice: { currencyIso: 'CLP', value: 2000 } };

test('CL receipt requires an empty initial cart and only the newly added unit', () => {
  assert.equal(assertCart({ code: 'cart', entries: [], totalItems: 0 }), 'cart');
  for (const initial of [cart, {}, { entries: [], totalItems: 1 }, { entries: [], appliedVouchers: [{}] }]) {
    assert.throws(() => assertCart(initial), /CART_CONFLICT/);
  }
  assert.equal(assertCart(cart, 'sku', 'cart'), 'cart');
  for (const change of [
    { code: 'another' }, { entries: [line, line] }, { totalItems: 2 }, { appliedVouchers: [{}] },
    { totalPrice: { currencyIso: 'PEN', value: 2000 } }, { totalPrice: { currencyIso: 'CLP', value: 0 } },
    ...[{ quantity: 2 }, { product: { code: 'another' } }, { isServiceEntry: true },
      { giveAway: true }, { selectedAddedServices: [{}] }].map(fields => ({ entries: [{ ...line, ...fields }] })),
  ]) assert.throws(() => assertCart({ ...cart, ...change }, 'sku', 'cart'), /BLOCKED/);
});

test('CL receipt requires confirmed adapter result and matching current-run CL S2 card record', () => {
  const started = Date.now();
  const orderCode = 'CL261218-12345678_1';
  const result = { orderCode, status: 'PASS', reason: 'CONFIRMED_CAUSAL_ORDER', stage: 'CONFIRMATION' };
  const record = { orderCode, status: 'CONFIRMED', kind: 'card', market: 'CL', environment: 'S2',
    runId: 'current', at: new Date(started).toISOString() };
  const verify = (outcome, attempt) => confirmedOrder(outcome, attempt, 'current', started);
  assert.equal(verify(result, record), 'CL261218-12345678');
  for (const change of [
    { status: 'OBSERVED_ORDER' }, { orderCode: 'CL261218-12345678_2' }, { runId: 'previous' },
    { market: 'MX' }, { environment: 'S1' }, { kind: 'transfer' }, { at: 'invalid' },
    { at: new Date(started - 1).toISOString() },
  ]) assert.throws(() => verify(result, { ...record, ...change }), /CURRENT_CONFIRMED_ORDER/);
  for (const change of [{ status: 'BLOCKED' }, { reason: 'UNCONFIRMED' }, { stage: 'PROVIDER' }]) {
    assert.throws(() => verify({ ...result, ...change }, record), /CURRENT_CONFIRMED_ORDER/);
  }
});

test('CL review CTA excludes unrelated receipt actions', () => {
  for (const label of ['Ver mi pedido', 'Revisar la orden', 'Review the Order']) assert.match(label, reviewLabel);
  for (const label of ['Rastrear pedido', 'Cancelar pedido', 'Ver ofertas', 'Review my profile']) assert.doesNotMatch(label, reviewLabel);
});
