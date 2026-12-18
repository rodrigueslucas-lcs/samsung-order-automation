const test = require('node:test');
const assert = require('node:assert/strict');
const { getCoQstConfig } = require('../../config/markets/co.js');
const { configure } = require('../../utils/localSamOrder.cjs');

test('CO uses the verified S2 refrigerator and preserves the S1 fixture', () => {
  const s2 = getCoQstConfig({ ENVIRONMENT: 'S2' });
  assert.equal(s2.sku, 'RT53DG6220S9CO');
  assert.equal(s2.pdpUrl.href, 'https://stg2.shop.samsung.com/co/p/' + s2.sku);
  const s1 = getCoQstConfig({ CO_QST_ENVIRONMENT: 'S1' });
  assert.equal(s1.pdpUrl.href, 'https://stg.shop.samsung.com/co/p/RF32CG5910B1CO');
});

test('CO Rewards local order uses the campaign product unless the operator selected one', () => {
  const selection = { 'new-order': true, id: 'SAM-24915', suite: 'QST', env: 'S2',
    market: 'CO', store: 'BASE_STORE', cases: [{ currentRuntime: {} }] };
  const env = {};
  configure(selection, env);
  assert.equal(env.CO_QST_SKU, getCoQstConfig({}).sku);
  const explicit = { CO_QST_SKU: 'SM-A346MLVELTC', CO_QST_PDP_URL: 'https://stg2.shop.samsung.com/co/p/SM-A346MLVELTC' };
  configure(selection, explicit);
  assert.equal(explicit.CO_QST_SKU, 'SM-A346MLVELTC');
  assert.equal(getCoQstConfig(explicit).pdpUrl.href, explicit.CO_QST_PDP_URL);
});
