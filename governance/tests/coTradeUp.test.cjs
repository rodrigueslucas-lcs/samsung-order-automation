const test = require('node:test');
const assert = require('node:assert/strict');
const { tradeUpContract } = require('../../utils/tvTradeUp.cjs');
const { verifyOffer, verifyService } = tradeUpContract('CO');
const sku = 'UN65DU8200KXZL';
const before = {
  totalPrice: { currencyIso: 'COP', value: 2000000 },
  entries: [{ entryNumber: 1, product: { code: sku }, quantity: 1,
    availableServices: [{ serviceCategory: { code: 'tradeup' } }] }],
};

test('CO TV offer cannot use another country, currency or a trade-in', () => {
  verifyOffer(before, sku);
  assert.throws(() => tradeUpContract('PE'));
  assert.throws(() => tradeUpContract('CL').verifyOffer(before, sku));
  assert.throws(() => verifyOffer({...before, totalPrice:{currencyIso:'CLP',value:1}}, sku));
  const other = structuredClone(before);
  other.entries[0].availableServices[0].serviceCategory.code = 'tradein';
  assert.throws(() => verifyOffer(other, sku), /CO_TRADE_UP_OFFER/);
});

test('CO TV service must be persisted for exactly the TV that offered it', () => {
  const service = { serviceType: 'TRADE_UP', quantity: 1, serviceProduct: { code: 'TV' } };
  const after = structuredClone(before);
  after.hasTradeUp = true;
  after.entries[0].selectedAddedServices = [structuredClone(service)];
  after.externalServiceEntries = [{ ...service, orderEntry: { entryNumber: 1, product: { code: sku } } }];
  assert.equal(verifyService(before, after, sku).serviceSku, 'TV');
  after.externalServiceEntries[0].orderEntry.entryNumber = 2;
  assert.throws(() => verifyService(before, after, sku), /CO_TRADE_UP_LINKAGE/);
});
