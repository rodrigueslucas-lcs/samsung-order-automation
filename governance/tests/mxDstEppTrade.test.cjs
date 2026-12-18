const test = require('node:test');
const assert = require('node:assert/strict');
const { getEppConfig } = require('../../config/markets/epp');
const c = require('../../utils/mxDstEppTrade.cjs');

for (const [id, sku, serviceType, category] of [
  ['SAM-25027', 'QN85QN85BAFXZX', 'TRADE_UP', 'tradeup'],
  ['SAM-25028', 'SM-F956BDBMLTM', 'TRADE_IN', 'tradein'],
]) {
  const root = 'https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/';
  const cfg = getEppConfig('MX', {
    ENVIRONMENT: 'S2', MX_EPP_QST_SKU: sku, MX_EPP_QST_PDP_URL: root + 'p/' + sku,
  });
  const title = id + ' @dst @mx @epp';
  const before = {
    code: '00089', totalPrice: { currencyIso: 'MXN', value: 10000 },
    entries: [{ entryNumber: 4, product: { code: sku }, quantity: 1,
      availableServices: [{ serviceCategory: { code: category } }] }],
  };
  const after = structuredClone(before);
  const service = { serviceType, quantity: 1, serviceProduct: { code: 'service-sku' } };
  after[category === 'tradeup' ? 'hasTradeUp' : 'hasTradeIn'] = true;
  after.entries[0].selectedAddedServices = [service];
  after.externalServiceEntries = [{ ...service, orderEntry: { entryNumber: 4, product: { code: sku } } }];

  test(id + ' limits execution to primary Pymes S2 and the correct product category', () => {
    c.assertScope(cfg, title, id);
    const other = category === 'tradeup' ? 'SM-F956BDBMLTM' : 'QN85QN85BAFXZX';
    for (const override of [
      { environment: 'S1' }, { market: 'CO' }, { program: 'alianzas' }, { authSlot: 'second' },
      { cartUrl: new URL('https://stg2.shop.samsung.com/mx/cart') }, { pdpUrl: new URL(root) },
      { sku: other, pdpUrl: new URL(root + 'p/' + other) },
    ]) assert.throws(() => c.assertScope({ ...cfg, ...override }, title, id));
    assert.throws(() => c.assertScope(cfg, 'other', id));
  });

  test(id + ' only accepts a matching programme service POST and line', () => {
    const target = c.serviceTarget(cfg, before, id);
    const base = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pymesmx/users/current/carts/';
    const path = base + '00089/entries/4/services';
    const request = (url, method = 'POST') => ({ method: () => method, url: () => url });
    assert.ok(target(request(path)));
    assert.ok(target(request(base + 'current/entries/4/services?lang=es_MX')));
    assert.ok(!target(request(path, 'GET')));
    for (const url of [path.replace('00089', '00090'), path.replace('pymesmx', 'mx'),
      path.replace('s2-', 's1-'), path.replace('/4/', '/0/'), path + '/another']) {
      assert.ok(!target(request(url)));
    }
  });

  test(id + ' requires a clean single product and a newly linked persisted service', () => {
    assert.deepEqual(c.verifyLinkedService(before, after, sku, id), {
      sku, service: serviceType, serviceSku: 'service-sku', quantity: 1,
    });
    assert.throws(() => c.verifyOffer(after, sku, id));
    const wrong = structuredClone(before);
    wrong.entries[0].availableServices[0].serviceCategory.code = 'other';
    assert.throws(() => c.verifyOffer(wrong, sku, id));
    for (const mutate of [
      a => a.entries.push(a.entries[0]), a => a.code = 'other', a => a.totalPrice.currencyIso = 'COP',
      a => a.entries[0].quantity = 2, a => a.entries[0].entryNumber = 6,
      a => a.entries[0].selectedAddedServices = [], a => a.externalServiceEntries[0].serviceType = 'CARE',
      a => a.externalServiceEntries[0].orderEntry.product.code = 'OTHER',
      a => a.externalServiceEntries[0].serviceProduct = { code: 'different' },
      a => a.externalServiceEntries[0].orderEntry.entryNumber = 6,
      a => a.externalServiceEntries[0].quantity = 2, a => a.hasTradeUp = a.hasTradeIn = true,
    ]) {
      const invalid = structuredClone(after);
      mutate(invalid);
      assert.throws(() => c.verifyLinkedService(before, invalid, sku, id));
    }
  });
}
