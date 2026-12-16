const test = require('node:test');
const assert = require('node:assert/strict');
const { getMxConfig } = require('../../utils/mxConfig');
const { withMxQstStock } = require('../../tests/markets/mx/qst/base-store/mxQstStock.cjs');

test('MX S2 scopes S25+ to Cash and Track Order and Fold6 to other affected cases', () => {
  const cfg = getMxConfig({ MX_QST_ENVIRONMENT: 'S2' });
  for (const id of [24986,24988,24989,24990,24991,24992,24993,24994,24995,24999,25000,25001,25002,25005,25010,25016]) {
    const updated = withMxQstStock(cfg, 'SAM-'+id+' @qst', {});
    const sku = id === 25005 || id === 25010 ? 'SM-S936BDBMLTM' : 'SM-F956BDBMLTM';
    assert.equal(updated.sku,sku);
    assert.equal(updated.pdpUrl.href,'https://stg2.shop.samsung.com/mx/p/' + sku);
  }
  for (const title of ['SAM-25004 @qst', 'SAM-249880', 'SAM-24971 @qst'])
    assert.equal(withMxQstStock(cfg,title,{}),cfg);
  for (const field of ['MX_QST_SKU','MX_SMOKE_SKU','MX_SMOKE_PDP_URL'])
    assert.equal(withMxQstStock(cfg,'SAM-24988',{[field]:'explicit'}),cfg);
  for (const item of [getMxConfig({}), {...cfg,country:'PE'}, {...cfg,sku:'other'}, {...cfg,baseUrl:new URL('https://stg2.shop.samsung.com/mx/epp/')}])
    assert.equal(withMxQstStock(item,'SAM-24988',{}),item);
  assert.equal(cfg.sku,'SM-F741BAKJLTM');
});
