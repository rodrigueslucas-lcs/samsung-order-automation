const test = require('node:test');
const assert = require('node:assert/strict');
const {sourceEntry, quotedDiscount, verifyLinkedDiscount} = require('../../flows/pe/tradeUpEvidence.cjs');

function fixture() {
  return {entries:[{product:{code:'TV'}, quantity:1, selectedAddedServices:[],
    availableServices:[{serviceCategory:{code:'smc'}},{serviceCategory:{code:'tradeup'}}]}]};
}
test('PE Trade-up requires the native tradeup offer on one clean TV', () => {
  const cart = fixture();
  assert.equal(sourceEntry(cart, 'TV'), cart.entries[0]);
  cart.entries[0].availableServices[1].serviceCategory.code = 'tradein';
  assert.throws(() => sourceEntry(cart, 'TV'), /NOT_OFFERED/);
  for (const override of [{quantity:2}, {isServiceEntry:true}, {giveAway:true}, {selectedAddedServices:[{}]}]) {
    const changed = fixture();
    Object.assign(changed.entries[0], override);
    assert.throws(() => sourceEntry(changed, 'TV'), /SOURCE_REQUIRED/);
  }
  assert.throws(() => sourceEntry(fixture(), 'PHONE'), /SOURCE_REQUIRED/);
});

test('PE Ecocanje links exactly one persisted service to the selected TV and the quoted PEN discount', () => {
  const before = fixture();
  before.entries[0].entryNumber = 0;
  before.totalPrice = {currencyIso:'PEN',value:1000};
  const after = structuredClone(before);
  after.totalPrice.value = 850;
  const service = {serviceType:'TRADE_UP',serviceProduct:{code:'TRADE'},quantity:1};
  after.entries[0].selectedAddedServices = [structuredClone(service)];
  after.externalServiceEntries = [{...service, orderEntry:{entryNumber:0,product:{code:'TV'}},
    discountAmount:{currencyIso:'PEN',value:150}}];
  verifyLinkedDiscount(before, after, 'TV', 150);
  for (const change of [
    cart => cart.entries.push({}),
    cart => cart.externalServiceEntries.push({}),
    cart => { cart.externalServiceEntries[0].orderEntry.entryNumber = 1; },
    cart => { cart.externalServiceEntries[0].orderEntry.product.code = 'OTHER'; },
    cart => { cart.externalServiceEntries[0].serviceProduct.code = 'OTHER'; },
    cart => { cart.externalServiceEntries[0].serviceProduct = cart.entries[0].selectedAddedServices[0].serviceProduct = undefined; },
    cart => { cart.entries[0].selectedAddedServices[0].quantity = 2; },
    cart => { cart.externalServiceEntries[0].discountAmount.currencyIso = 'USD'; },
    cart => { cart.externalServiceEntries[0].discountAmount.value = 100; },
    cart => { cart.totalPrice.value = 1000; }
  ]) {
    const changed = structuredClone(after);
    change(changed);
    assert.throws(() => verifyLinkedDiscount(before, changed, 'TV', 150), /LINKED_DISCOUNT_UNPROVEN/);
  }
});
test('PE Ecocanje requires a single positive PEN quote', () => {
  const quote = 'Descuento por Ecocanje\nS/ 150.00';
  assert.equal(quotedDiscount(quote), 150);
  assert.equal(quotedDiscount(quote.replace('150','1,150')), 1150);
  for (const text of ['S/ 150.00', quote + quote, quote.replace('150', '0'), quote.replace('S/', '$')]) {
    assert.throws(() => quotedDiscount(text), /QUOTE_REQUIRED/);
  }
});
