const test = require('node:test');
const assert = require('node:assert/strict');
const { assertScope } = require('../../utils/peDstEppDesktop.cjs');
const layout = require('../../utils/dstEppDesktop.cjs');
const cl = require('../../utils/clDstEppDesktop.cjs');

test('PE desktop stays in VIP S2 on its configured SKU with checkout submission disabled', () => {
  const rootUrl = new URL('https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/');
  const config = { rootUrl, market: 'PE', environment: 'S2', program: 'pe_membership_vip', authSlot: 'primary',
    sku: 'phone', pdpUrl: new URL('p/phone', rootUrl), cartUrl: new URL('cart', rootUrl) };
  const info = { title: 'SAM-25124 @dst' };
  const env = { DST_ENVIRONMENT: 'S2' };
  assertScope(config, info, env);
  for (const change of [{ market: 'CL' }, { environment: 'S1' }, { program: 'alianzas' }, { authSlot: 'second' },
    { cartUrl: new URL('/pe/cart', rootUrl) }, { pdpUrl: new URL('/pe/p/phone', rootUrl) }, { sku: 'tv' }]) {
    assert.throws(() => assertScope({ ...config, ...change }, info, env), /PE_EPP_DESKTOP/);
  }
  assert.throws(() => assertScope(config, { title: 'SAM-24850 @dst' }, env), /NON_FINANCIAL/);
  for (const key of ['ALLOW_ORDER_SUBMIT', 'ALLOW_PAYMENT_SUBMIT']) {
    assert.throws(() => assertScope(config, info, { ...env, [key]: '1' }), /NON_FINANCIAL/);
  }
});

test('all seven CL and PE desktop stages share checks but report their own market', () => {
  const clean = { width: 1440, height: 900, images: 1, broken: [], stretched: [], copyright: true,
    clipped: 0, overflow: false, residue: false, largestGap: 152, visibleElements: 50 };
  const stages = ['home', 'plp', 'pdp', 'cart', 'contact', 'delivery', 'payment'];
  const rows = stages.map(stage => ({ stage, issues: layout.findings(stage, clean) }));
  layout.validateJourney(rows, 'PE');
  cl.validateJourney(rows);
  assert.throws(() => layout.validateJourney(rows.toReversed(), 'PE'), /PE_EPP_DESKTOP_INCOMPLETE/);
  for (const row of rows) {
    assert.throws(() => layout.validateJourney(rows.filter(item => item !== row), 'PE'), /PE_EPP_DESKTOP_INCOMPLETE/);
    const faulty = { ...clean, visibleElements: 0, copyright: false };
    const issues = layout.findings(row.stage, faulty);
    assert.deepEqual(issues, cl.findings(row.stage, faulty));
    assert.ok(issues.includes('empty page'));
    const result = rows.map(item => item === row ? { stage: item.stage, issues } : item);
    assert.throws(() => layout.validateJourney(result, 'PE'), /PE_EPP_DESKTOP_VISUAL_FAILURE/);
    assert.throws(() => cl.validateJourney(result), /CL_EPP_DESKTOP_VISUAL_FAILURE/);
  }
});
