const test = require('node:test');
const assert = require('node:assert/strict');
const care = require('../../utils/peDstPdpCare.cjs');
const shop = 'https://stg2.shop.samsung.com';

const env = { TEST_MARKET: 'PE', TEST_SUITE: 'DST', TEST_STORE: 'BASE_STORE', DST_ENVIRONMENT: 'S2', DST_PRIORITY: 'P2' };
const info = { title: 'SAM-25071 @dst @pe @base-store' };
const config = {
  sku: 'SM-F741BLBKPEO', pdpUrl: new URL('/pe/p/SM-F741BLBKPEO', shop),
  market: 'PE', environment: 'S2', cartUrl: new URL('/pe/cart', shop),
  setupUrl: new URL('/getcookie.html', shop), baseUrl: new URL('/pe/', shop),
};
test('SAM-25071 requires PE S2 guest and a matching staging PDP', () => {
  care.assertScope(info, config, env);
  for (const change of [{ TEST_STORE: 'EPP' }, { TEST_SUITE: 'QST' }, { DST_ENVIRONMENT: 'S1' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PROFILE_WRITE: '1' },
    { ALLOW_REWARDS_REDEEM: '1' }, { ALLOW_CRONJOB_RUN: '1' }]) {
    assert.throws(() => care.assertScope(info, config, { ...env, ...change }));
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-25072 @dst' }]) {
    assert.throws(() => care.assertScope({ ...info, ...change }, config, env));
  }
  assert.throws(() => care.assertScope(info, { ...config, cartUrl: new URL('/cl/cart', shop) }, env));
});

test('PE Care+ allows only the configured S2 PDP, bootstrap, Home and cart', () => {
  for (const url of [config.setupUrl, config.baseUrl, config.pdpUrl, config.cartUrl]) {
    assert.equal(care.allowedPage(url.href, config), true);
  }
  for (const url of ['https://p6-pre-qa2.samsung.com/pe/', shop + '/pe/p/wrong', shop + '/pe/checkout/one',
    shop + '/cl/cart', 'https://shop.samsung.com/pe/cart']) {
    assert.equal(care.allowedPage(url, config), false);
    assert.throws(() => care.assertScope(info, { ...config, pdpUrl: new URL(url) }, env));
  }
});
