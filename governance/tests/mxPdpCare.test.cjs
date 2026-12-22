const test = require('node:test');
const assert = require('node:assert/strict');
const care = require('../../utils/mxPdpCare.cjs');
const stock = require('../../tests/markets/mx/qst/base-store/mxQstStock.cjs');
const { getMxConfig } = require('../../utils/mxConfig');

test('MX PDP Care requires its explicit S2 scope and leaves overrides intact', () => {
  const title = 'SAM-24981 @qst';
  const config = stock.withMxQstStock(getMxConfig({ ENVIRONMENT: 'S2' }), title, {});
  care.assertScope(config, { title });
  assert.throws(() => care.assertScope(config, { title, retry: 1 }));
  assert.throws(() => care.assertScope({ ...config, country:'PE' }, { title }));
  const custom = { ...config, sku:'OTHER' };
  assert.equal(stock.withMxQstStock(custom, title, { MX_QST_SKU:'OTHER' }), custom);
  assert.throws(() => care.assertScope(custom, { title }));
});

test('MX PDP Care preserves existing guest products and applied discounts', () => {
  const empty = { code:'test', entries:[] };
  assert.equal(care.emptyCart(empty), 'test');
  for (const value of [{}, { ...empty, entries:[{}] }, { ...empty, appliedVouchers:[{}] }, { ...empty, hasTradeUp:true }]) {
    assert.throws(() => care.emptyCart(value));
  }
});

test('native combined request requires both configured SKUs and the MX S2 endpoint', () => {
  const url = care.api + care.site + 'addToCart/multi/';
  const payload = JSON.stringify([{ code: care.sku }, { code: care.planSku }]);
  const check = (body, path = url, method = 'POST') => care.isAdd({ method: () => method, url: () => path, postData: () => body });
  assert.ok(check(payload));
  for (const body of ['', care.sku, care.planSku, payload + ' SM-OTHER']) assert.ok(!check(body));
  assert.ok(!check(payload, url.replace('/mx/', '/co/')));
  assert.ok(!check(payload, url.replace('s2-', 's1-')));
  assert.ok(!check(payload, url, 'GET'));
  assert.equal(care.quote('$ 99.00/mensual').quoted, 99);
  for (const price of ['$ 99.00', '$ 0.00/mensual', '$ 99.00/mensual $ 49.00/mensual']) assert.throws(() => care.quote(price));
});

test('MX Care cleanup is bound to the one observed non-service entry and current S2 guest cart', () => {
  assert.throws(() => care.matchRemoval(undefined));
  const matches = care.matchRemoval(0);
  const url = 'https://s2-smb-api-cdn.ecom-stg.samsung.com' + care.site + 'users/current/carts/current/entries/0';
  const request = (path, verb = 'DELETE') => ({ method: () => verb, url: () => path });
  assert.ok(matches(request(url)));
  assert.ok(!matches(request(url, 'POST')));
  for (const other of [url + '1', url.replace('/0', '/1'), url.replace('/mx/', '/cl/'), url.replace('s2-', 's1-')]) {
    assert.ok(!matches(request(other)));
  }
});
