const test = require('node:test');
const assert = require('node:assert/strict');
const { verifyOffer, verifyService } = require('../../utils/clTradeUp.cjs');
const sku = 'QN85QN900DGXZS';
const before = {
  totalPrice: { currencyIso: 'CLP', value: 300000 },
  entries: [{ entryNumber: 0, product: { code: sku }, quantity: 1,
    availableServices: [{ serviceCategory: { code: 'tradeup' } }] }],
};

test('CL requires a native Trade-up offer on one clean TV', () => {
  verifyOffer(before, sku);
  assert.throws(() => verifyOffer(before, 'SM-S928BZKKLTL'), /SINGLE_TV/);
  assert.throws(() => verifyOffer({ ...before, hasTradeUp: true }, sku), /PREEXISTING/);
  const other = structuredClone(before);
  other.entries[0].availableServices[0].serviceCategory.code = 'tradein';
  assert.throws(() => verifyOffer(other, sku), /OFFER_REQUIRED/);
});

test('CL Trade-up requires exactly one matching cart and external service after reload', () => {
  const service = { serviceType: 'TRADE_UP', quantity: 1, serviceProduct: { code: 'TRADE-TV' } };
  const after = structuredClone(before);
  after.hasTradeUp = true;
  after.entries[0].selectedAddedServices = [structuredClone(service)];
  after.externalServiceEntries = [{ ...service, orderEntry: { entryNumber: 0, product: { code: sku } } }];
  assert.equal(verifyService(before, after, sku).serviceSku, 'TRADE-TV');
  for (const mutation of [
    cart => { cart.externalServiceEntries[0].orderEntry.product.code = 'OTHER'; },
    cart => { cart.externalServiceEntries[0].orderEntry.entryNumber = 1; },
    cart => { cart.externalServiceEntries[0].quantity = 2; },
    cart => { cart.externalServiceEntries[0].serviceProduct.code = ''; },
    cart => { cart.entries[0].selectedAddedServices[0].serviceType = 'TRADE_IN'; },
    cart => { cart.hasTradeUp = false; },
    cart => cart.externalServiceEntries.push({}),
  ]) {
    const invalid = structuredClone(after);
    mutation(invalid);
    assert.throws(() => verifyService(before, invalid, sku), /LINKAGE_UNPROVEN/);
  }
});
