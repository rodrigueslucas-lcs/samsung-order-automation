const test = require('node:test');
const assert = require('node:assert/strict');
const { assertScope, findings, validateJourney } = require('../../utils/clDstEppDesktop.cjs');

test('CL EPP desktop requires a non-financial S2 Alianzas run and its programme product', () => {
  const rootUrl = new URL('https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/');
  const config = { rootUrl, market: 'CL', environment: 'S2', program: 'alianzas', authSlot: 'primary',
    sku: 'example', pdpUrl: new URL('p/example', rootUrl), cartUrl: new URL('cart', rootUrl) };
  const info = { title: 'SAM-24850 @dst' };
  const env = { DST_ENVIRONMENT: 'S2' };
  assertScope(config, info, env);
  for (const change of [{ market: 'CO' }, { environment: 'S1' }, { program: 'other' }, { authSlot: 'second' },
    { cartUrl: new URL('/cl/cart', rootUrl) }, { pdpUrl: new URL('/cl/p/example', rootUrl) }, { sku: '' }]) {
    assert.throws(() => assertScope({ ...config, ...change }, info, env), /CL_EPP_DESKTOP/);
  }
  for (const key of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT']) {
    assert.throws(() => assertScope(config, info, { ...env, [key]: '1' }), /NON_FINANCIAL/);
  }
});

test('registered CL EPP desktop requires all seven distinct programme stages in order', () => {
  const clean = { width: 1440, height: 900, images: 1, broken: [], stretched: [], copyright: true,
    clipped: 0, overflow: false, residue: false, largestGap: 152, visibleElements: 50 };
  const stages = ['home', 'plp', 'pdp', 'cart', 'contact', 'delivery', 'payment'];
  const rows = stages.map(stage => ({ stage, issues: findings(stage, clean) }));
  validateJourney(rows);
  for (const stage of stages) {
    assert.throws(() => validateJourney(rows.filter(row => row.stage !== stage)), /INCOMPLETE/);
    for (const invalid of [{ width: 390 }, { broken: [2] }, { stretched: [0] }, { clipped: 1 },
      { copyright: false }, { residue: true }, { largestGap: 925 }, { visibleElements: 0 }]) {
      const result = rows.map(row => row.stage === stage ? { stage, issues: findings(stage, { ...clean, ...invalid }) } : row);
      assert.throws(() => validateJourney(result), /VISUAL_FAILURE/);
    }
  }
  assert.throws(() => validateJourney(rows.toReversed()), /INCOMPLETE/);
  assert.deepEqual(findings('plp', { ...clean, images: 0 }), ['missing images']);
});
