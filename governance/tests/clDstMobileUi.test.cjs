const test = require('node:test');
const assert = require('node:assert/strict');
const { getClQstConfig } = require('../../config/markets/cl');
const { mobileUiProduct } = require('../../flows/cl/dstMobileUi.cjs');

test('SAM-24834 on S2 selects the proven S25 Ultra without modifying the CL default', () => {
  const config = getClQstConfig({ CL_QST_ENVIRONMENT: 'S2' });
  const product = mobileUiProduct(Object.freeze(config), {});
  assert.equal(product.sku, 'SM-S938BZKKLTL');
  assert.equal(product.pdpUrl.href, 'https://stg2.shop.samsung.com/cl/p/SM-S938BZKKLTL');
  assert.equal(config.sku, 'SM-S918BZKILTL');
  assert.equal(config.pdpUrl.href, 'https://stg2.shop.samsung.com/cl/p/SM-S918BZKILTL');
  assert.deepEqual({ ...product, sku: config.sku, pdpUrl: config.pdpUrl }, config);
});

test('SAM-24834 preserves operator selections, including the original S23 Ultra SKU or PDP', () => {
  for (const selection of [
    { CL_QST_SKU: 'SM-S918BZKILTL' },
    { CL_QST_SKU: 'SM-S928BZKKLTL' },
    { CL_QST_PDP_URL: 'https://stg2.shop.samsung.com/cl/p/SM-S918BZKILTL' },
    { CL_QST_PDP_URL: 'https://stg2.shop.samsung.com/cl/p/SM-A566EZKALTL' },
    { CL_QST_SKU: 'SM-A566EZKALTL', CL_QST_PDP_URL: 'https://stg2.shop.samsung.com/cl/p/SM-A566EZKALTL' },
  ]) {
    const env = { CL_QST_ENVIRONMENT: 'S2', ...selection };
    const config = getClQstConfig(env);
    assert.equal(mobileUiProduct(config, env), config);
  }
});

test('SAM-24834 leaves S1, other markets, storefronts and preconfigured products untouched', () => {
  const base = getClQstConfig({ CL_QST_ENVIRONMENT: 'S2' });
  for (const config of [
    getClQstConfig({ CL_QST_ENVIRONMENT: 'S1' }),
    { ...base, market: 'PE' },
    { ...base, sku: 'SM-S928BZKKLTL' },
    { ...base, pdpUrl: new URL('/cl/p/SM-S918BZKILTL', 'https://other.invalid/') },
  ]) assert.equal(mobileUiProduct(config, {}), config);
});
