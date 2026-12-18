const assert = require('node:assert/strict');
const { test } = require('node:test');
const { plan } = require('../../utils/samRunner.cjs');
const { getClQstConfig } = require('../../config/markets/cl');
const { scope, isAdd, cartSnapshot, carePrice, buyingToolBundle, site, commerce } = require('../../utils/clDstPdpServices.cjs');

const care = { sku: 'SM-S938BZBOMEA', carePrice: 178990 };
test('SAM-24801 is scoped to CL S2 Zephyr SKU and never grants a financial or profile write', () => {
  const { env } = plan(['sam', 'SAM-24801', '--env=S2'], {});
  const config = getClQstConfig(env);
  const info = { title: 'SAM-24801 @dst' };
  assert.equal(scope(info, config, env).sku, care.sku);
  const alternate = scope(info, config, { ...env, CL_DST_CARE_SKU: 'SM-S938BZKKLTL' });
  assert.equal(alternate.officialSku, care.sku);
  assert.equal(alternate.sku, 'SM-S938BZKKLTL');
  for (const change of [{ TEST_MARKET: 'MX' }, { TEST_STORE: 'EPP' }, { TEST_SUITE: 'QST' }, { DST_ENVIRONMENT: 'S1' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PROFILE_WRITE: '1' }, { CL_DST_CARE_SKU: 'SM-FOLD' }]) {
    assert.throws(() => scope(info, config, { ...env, ...change }));
  }
  assert.throws(() => scope({ ...info, retry: 1 }, config, env));
});

test('PDP allows S2 CL add only, no order, service applied in cart, or cross-market writes', () => {
  const post = url => isAdd({ method: () => 'POST', url: () => url });
  for (const origin of commerce) {
    assert.equal(post(origin + site + 'addToCart/multi/'), true);
    assert.equal(post(origin + site + 'users/current/carts/current/entries/0/services'), false);
    assert.equal(post(origin + site + 'submitOrder'), false);
    assert.equal(post(origin + site.replace('/cl/', '/co/') + 'addToCart/multi/'), false);
  }
  assert.equal(post('https://www.samsung.com' + site + 'addToCart/multi/'), false);
});

test('The CL gift step must carry the selected phone and one Care+ plan before Add', () => {
  const sku = 'SM-S938BZKKLTL';
  const bundle = sku + ',P-GT-HKXXHHBC,EF-QF741CTEGWW';
  assert.deepEqual(buyingToolBundle(bundle, sku), { planSku:'P-GT-HKXXHHBC', accessory:'EF-QF741CTEGWW' });
  for (const wrong of [null, sku, sku + ',EF-QF741CTEGWW', bundle + ',P-OTHER', bundle + ',' + sku,
    bundle.replace(sku, care.sku), bundle.replace('EF-QF741CTEGWW', 'EF-OTHER')]) {
    assert.throws(() => buyingToolBundle(wrong, sku), /INVALID_BUNDLE/);
  }
});

test('CL Care+ uses the full quoted price, a linked service line and exact source phone', () => {
  const quote = carePrice('Robo\n$ 14.915 al mes o $ 178.990');
  assert.equal(quote, 178990);
  assert.throws(() => carePrice('Robo $ 14.915 al mes'));
  const service = { quantity: 1, serviceProduct: { code: 'P-GT-TEST' } };
  const phone = { quantity: 1, product: { code: care.sku }, selectedAddedServices: [service] };
  const line = { quantity: 1, isServiceEntry: true, product: service.serviceProduct, totalPrice: { value: quote } };
  const cart = { entries: [phone, line], totalPrice: { currencyIso: 'CLP', value: 800000 } };
  const accessory = { quantity:1, giveAway:false, product:{code:'EF-QF741CTEGWW'}, totalPrice:{value:44990} };
  const bundled = { ...cart, entries:[phone, line, accessory] };
  const expected = { ...care, accessory:accessory.product.code, planSku:service.serviceProduct.code };
  assert.equal(cartSnapshot(bundled, expected).accessoryPrice, 44990);
  assert.throws(() => cartSnapshot(bundled, care));
  assert.throws(() => cartSnapshot(cart, expected), /BUNDLE_MISMATCH/);
  for (const row of [{...accessory,quantity:2},{...accessory,product:{code:'EF-OTHER'}}]) {
    assert.throws(() => cartSnapshot({...cart,entries:[phone,line,row]}, expected), /BUNDLE_MISMATCH/);
  }
  assert.equal(cartSnapshot(cart, care).planSku, service.serviceProduct.code);
  assert.throws(() => cartSnapshot(cart, { ...care, planSku:'P-OTHER' }), /PLAN_REQUIRED/);
  assert.throws(() => cartSnapshot(cart, care, true), /PRESERVED/);
  assert.throws(() => cartSnapshot(cart, { ...care, carePrice: quote - 1 }), /PRICE_MISMATCH/);
  for (const entries of [[phone], [phone, phone, line], [line], [{ ...phone, quantity: 2 }, line]]) {
    assert.throws(() => cartSnapshot({ ...cart, entries }, care));
  }
});
