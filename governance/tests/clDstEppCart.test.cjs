const test = require('node:test');
const assert = require('node:assert/strict');
const { assertScope } = require('../../utils/clDstEppCart.cjs');
const { programmeAddonSku, verifyAddonLines } = require('../../utils/cartAddons.cjs');
const { assertCart } = require('../../utils/clDstEppReceipt.cjs');

const rootUrl = new URL('https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/');
const sku = 'QN85QN900DGXZS';
const config = { market: 'CL', environment: 'S2', authSlot: 'primary', program: 'alianzas',
  rootUrl, cartUrl: new URL('cart', rootUrl), sku, pdpUrl: new URL('p/' + sku, rootUrl) };
const env = { DST_ENVIRONMENT: 'S2' };
const info = id => ({ title: id + ' @dst @cl @epp @p2', retry: 0 });

for (const id of ['SAM-24845', 'SAM-24846']) {
  test(id + ' requires the intended S2 programme, primary account and a non-financial attempt', () => {
    assertScope(config, info(id), id, env);
    for (const change of [{ environment: 'S1' }, { market: 'PE' }, { program: 'colaboradores' }, { apiSite: 'cl' },
      { authSlot: 'second' }, { cartUrl: new URL('/cl/cart', rootUrl) }, { pdpUrl: new URL('p/OTHER', rootUrl) }]) {
      assert.throws(() => assertScope({ ...config, ...change }, info(id), id, env), /CL_EPP_CART/);
    }
    for (const change of [{ DST_ENVIRONMENT: 'S1' }, { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' }]) {
      assert.throws(() => assertScope(config, info(id), id, { ...env, ...change }), /NON_FINANCIAL/);
    }
    assert.throws(() => assertScope(config, { ...info(id), retry: 1 }, id, env), /NON_FINANCIAL/);
    assert.throws(() => assertScope(config, info('SAM-24799'), id, env), /NON_FINANCIAL/);
  });
}

test('CL EPP Trade-up rejects non-TV products before using a session or adding to the cart', () => {
  const phone = { ...config, sku: 'SM-S928BZKKLTL', pdpUrl: new URL('p/SM-S928BZKKLTL', rootUrl) };
  assertScope(phone, info('SAM-24845'), 'SAM-24845', env);
  assert.throws(() => assertScope(phone, info('SAM-24846'), 'SAM-24846', env), /TV_SKU/);
});

test('EPP add-on links must identify a distinct product within the same programme', () => {
  const addon = 'SM-R630NZAALTA';
  for (const link of ['p/' + addon, rootUrl.pathname + 'p/' + addon, rootUrl.href + 'p/' + addon + '/']) {
    assert.equal(programmeAddonSku(link, config), addon);
  }
  for (const link of [null, '/cl/p/' + addon, 'p/' + sku, '/cl/multistore/other/other/p/' + addon,
    'https://www.samsung.com/cl/p/' + addon, '../p/' + addon, 'cart', 'p/one/p/two', 'p/ADD?redirect=x']) {
    assert.throws(() => programmeAddonSku(link, config), /CART_/);
  }
  const mx = { ...config, market: 'MX', rootUrl: new URL('https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/') };
  assert.equal(programmeAddonSku(mx.rootUrl.href + 'p/ADD-MX', mx), 'ADD-MX');
  assert.throws(() => programmeAddonSku(rootUrl.href + 'p/ADD-CL', mx), /CART_/);
});

test('CL EPP preserves a non-empty cart and requires two distinct paid CLP lines after adding', () => {
  const totalPrice = { currencyIso: 'CLP', value: 100 };
  const line = code => ({ product: { code }, totalPrice, quantity: 1 });
  const cart = { code: 'test', totalPrice, entries: [line(sku)] };
  assert.throws(() => assertCart(cart), /CART_CONFLICT/);
  assertCart(cart, sku, 'test');
  assert.throws(() => assertCart(cart, sku, 'other'), /CART_CONFLICT/);
  const after = { ...cart, entries: [...cart.entries, line('ADD')] };
  verifyAddonLines(after, sku, 'ADD', 'CL');
  for (const change of [{ giveAway: true }, { quantity: 2 }, { isServiceEntry: true }, { totalPrice: { currencyIso: 'MXN', value: 100 } }]) {
    const invalid = { ...after, entries: [line(sku), { ...line('ADD'), ...change }] };
    assert.throws(() => verifyAddonLines(invalid, sku, 'ADD', 'CL'), /PAID_ENTRY/);
  }
});
