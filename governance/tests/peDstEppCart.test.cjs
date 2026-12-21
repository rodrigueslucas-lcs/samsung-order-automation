const test = require('node:test');
const assert = require('node:assert/strict');
const vip = require('../../utils/peDstEppCart.cjs');
const { programmeAddonSku } = require('../../utils/cartAddons.cjs');
const rootUrl = new URL('https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/');
const sku = 'UN65DU8200GXPE';
const config = { rootUrl, market: 'PE', program: 'pe_membership_vip', environment: 'S2', authSlot: 'primary',
  cartUrl: new URL('cart', rootUrl), sku, pdpUrl: new URL('p/' + sku, rootUrl) };
const env = { DST_ENVIRONMENT: 'S2' };
const pen = { currencyIso: 'PEN', value: 545.50 };
const empty = { code: 'test-cart', entries: [], totalUnitCount: 0 };
const source = { code: empty.code, totalPrice: pen, totalUnitCount: 1,
  entries: [{ quantity: 1, product: { code: sku }, totalPrice: pen, entryNumber: 2 }] };

test('PE VIP cart requires the selected programme, S2, matching approved PDP and a single non-financial attempt', () => {
  for (const id of ['SAM-25118', 'SAM-25120', 'SAM-25121']) {
    const info = { title: id + ' @dst' };
    vip.assertScope(config, info, id, env);
    for (const invalid of [{ market: 'CO' }, { authSlot: 'second' }, { environment: 'S1' }, { program: 'pe_yape' },
      { apiSite: 'pe' }, { rootUrl: new URL('/pe/', rootUrl) }, { cartUrl: new URL('/pe/cart', rootUrl) },
      { pdpUrl: new URL('p/OTHER', rootUrl) }]) {
      assert.throws(() => vip.assertScope({ ...config, ...invalid }, info, id, env), /PE_EPP_CART/);
    }
    for (const invalid of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-25119 @dst' }]) {
      assert.throws(() => vip.assertScope(config, { ...info, ...invalid }, id, env), /NON_FINANCIAL/);
    }
    for (const invalid of [{ DST_ENVIRONMENT: 'S1' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' }]) {
      assert.throws(() => vip.assertScope(config, info, id, { ...env, ...invalid }), /NON_FINANCIAL/);
    }
  }
  const phone = { ...config, sku: 'PHONE', pdpUrl: new URL('p/PHONE', rootUrl) };
  assert.throws(() => vip.assertScope(phone, { title: 'SAM-25121 @dst' }, 'SAM-25121', env), /TV_REQUIRED/);
  assert.throws(() => vip.assertScope(phone, { title: 'SAM-25119 @dst' }, 'SAM-25119', env), /PHONE_REQUIRED/);
});

test('PE VIP preserves existing cart data and requires one clean, paid source in the identical cart', () => {
  const code = vip.checkEmpty(empty);
  vip.checkSource(source, sku, code);
  for (const invalid of [{ entries: [{}] }, { code: '' }, { totalUnitCount: 1 }, { appliedVouchers: [{}] },
    { externalServiceEntries: [{}] }]) {
    assert.throws(() => vip.checkEmpty({ ...empty, ...invalid }), /BLOCKED/);
  }
  for (const invalid of [{ code: 'changed' }, { totalUnitCount: 2 }, { externalServiceEntries: [{}] },
    { totalPrice: { ...pen, currencyIso: 'USD' } }]) {
    assert.throws(() => vip.checkSource({ ...source, ...invalid }, sku, code));
  }
  for (const invalid of [{ quantity: 2 }, { selectedAddedServices: [{}] }, { giveAway: true },
    { entryNumber: -1 }, { totalPrice: { ...pen, value: 0 } }]) {
    const entries = [{ ...source.entries[0], ...invalid }];
    assert.throws(() => vip.checkSource({ ...source, entries }, sku, code));
  }
});

test('PE VIP accepts only distinct complementary products in the current programme', () => {
  assert.equal(programmeAddonSku(rootUrl.href + 'p/BUDS', config), 'BUDS');
  for (const link of ['/pe/p/BUDS', config.pdpUrl.href, '/pe/multistore/other/other/p/BUDS']) {
    assert.throws(() => programmeAddonSku(link, config));
  }
});

test('PE VIP Care+ write and Ecocanje assessment must belong to the selected VIP cart and entry', () => {
  const path = vip.api + 'users/current/carts/test-cart/';
  const service = path + 'entries/2/services';
  const assessment = path + 'assessment/TRADE_UP/json';
  assert.equal(vip.matchesCartAction(service, source, 'service'), true);
  assert.equal(vip.matchesCartAction(assessment.replace('test-cart', 'current'), source, 'assessment'), true);
  for (const bad of [assessment, service.replace('test-cart', 'other'), service.replace('/2/', '/1/'),
    service.replace('pe_membership_vip', 'pe'), service.replace('s2-', 's1-')]) {
    assert.equal(vip.matchesCartAction(bad, source, 'service'), false);
  }
  assert.equal(vip.matchesCartAction(assessment.replace('TRADE_UP', 'TRADE_IN'), source, 'assessment'), false);
});
