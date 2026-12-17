const test = require('node:test');
const assert = require('node:assert/strict');
const { tradeUpContract } = require('../../utils/tvTradeUp.cjs');
const { verifyOffer, verifyService } = tradeUpContract('MX');
const sku = 'QN85QN85BAFXZX';
const before = {
  totalPrice: { currencyIso: 'MXN', value: 10000 },
  entries: [{ entryNumber: 0, product: { code: sku }, quantity: 1,
    availableServices: [{ serviceCategory: { code: 'tradeup' } }] }],
};

test('MX 24982 requires a local TV with Trade-up eligibility, not the phone exchange', () => {
  verifyOffer(before, sku);
  for (const code of ['SM-F956BDBMLTM', 'UN65DU8200KXZL', 'QN85QN900DGXZS']) {
    const other = structuredClone(before);
    other.entries[0].product.code = code;
    assert.throws(() => verifyOffer(other, code), /MX_TRADE_UP_SINGLE_TV/);
  }
  const other = structuredClone(before);
  other.entries[0].availableServices[0].serviceCategory.code = 'tradein';
  assert.throws(() => verifyOffer(other, sku), /MX_TRADE_UP_OFFER/);
  assert.throws(() => verifyOffer({...before, totalPrice:{currencyIso:'COP', value:10000}}, sku));
});

test('MX requires one linked native Trade-up service on the exact source TV', () => {
  const after = structuredClone(before);
  const service = {serviceType:'TRADE_UP', quantity:1, serviceProduct:{code:'TV'}};
  after.hasTradeUp = true;
  after.entries[0].selectedAddedServices = [service];
  after.externalServiceEntries = [{...service, orderEntry:{entryNumber:0, product:{code:sku}}}];
  assert.equal(verifyService(before, after, sku).serviceSku, 'TV');
  assert.throws(() => verifyOffer(after, sku), /PREEXISTING/);
  after.externalServiceEntries[0].orderEntry.product.code = 'QN65Q70DAFXZX';
  assert.throws(() => verifyService(before, after, sku), /MX_TRADE_UP_LINKAGE/);
});
