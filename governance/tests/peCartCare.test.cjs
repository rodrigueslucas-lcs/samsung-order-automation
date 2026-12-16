const { test } = require('node:test');
const assert = require('node:assert/strict');
const { quoteFromPlan, provePeCare } = require('../../flows/pe/cartCare.cjs');
const sku = 'SM-F741BLBKPEO';
const offer = 'SC+: Mantenimiento preventivo. French Door (2 años)\nP-RE-NMXPR10C\nS/ 389.00';
const quote = quoteFromPlan(offer);
const pen = value => ({ currencyIso: 'PEN', value });
function cart() {
  return { entries: [
    { quantity: 1, product: { code: sku }, totalPrice: pen(5499),
      selectedAddedServices: [{ serviceProduct: { code: quote.planSku }, quantity: 1 }] },
    { quantity: 1, isServiceEntry: true, product: { code: quote.planSku }, totalPrice: pen(389) },
  ], totalPrice: pen(5888) };
}
test('PE accepts a single PEN Care+ quote and a linked, priced cart service', () => {
  assert.equal(quote.price, 389);
  assert.equal(quote.planSku, 'P-RE-NMXPR10C');
  assert.equal(provePeCare(cart(), sku, quote, pen(5499)).total, 5888);
  for (const other of [offer + '\nS/ 1.00', offer.replace('S/', '$'), offer.replace('SC+:', 'Warranty:')]) {
    assert.throws(() => quoteFromPlan(other));
  }
});
test('PE rejects an unrelated service, duplicate line, changed quote, currency or cart total', () => {
  for (const change of [
    c => { c.entries[0].selectedAddedServices = []; },
    c => { c.entries.push(c.entries[1]); },
    c => { c.entries[1].totalPrice.value = 390; },
    c => { c.entries[1].totalPrice.currencyIso = 'COP'; },
    c => { c.totalPrice.value = 5499; },
  ]) {
    const c = cart();
    change(c);
    assert.throws(() => provePeCare(c, sku, quote, pen(5499)));
  }
});
