const { requireProfileWrite } = require('./dstAddressContracts.cjs');

const id = 'SAM-24854';
const root = 'https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/';
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/alianzas/users/current/';

function assertScope(config, info, env = process.env) {
  requireProfileWrite(env);
  if (!info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      config.market !== 'CL' || config.program !== 'alianzas' || config.authSlot !== 'primary' ||
      config.environment !== 'S2' || (config.apiSite && config.apiSite !== 'alianzas') ||
      config.rootUrl?.href !== root || config.cartUrl?.href !== root + 'cart' ||
      env.TEST_MARKET !== 'CL' || env.TEST_SUITE !== 'DST' || env.TEST_STORE !== 'EPP' ||
      env.DST_PRIORITY !== 'P2' || env.ENVIRONMENT !== 'S2' || env.DST_ENVIRONMENT !== 'S2' ||
      env.DST_DIRECT_ORDER_ID || env.ALLOW_PAYMENT_SUBMIT !== '0' || env.ALLOW_ORDER_SUBMIT !== '0' ||
      env.ALLOW_REWARDS_REDEEM !== '0' || env.ALLOW_CRONJOB_RUN === '1') {
    throw Error('CL_EPP_CHECKOUT_EDIT_SCOPE_REQUIRED');
  }
  if (!config.sku || config.pdpUrl?.href !== root + 'p/' + config.sku) {
    throw Error('BLOCKED: CL_EPP_CART_PRODUCT_REQUIRED');
  }
}

function assertDelivery(pageUrl, reads) {
  const url = new URL(pageUrl);
  if (url.origin + url.pathname !== root + 'checkout/one' ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_DELIVERY' || reads.scope.api !== api) {
    throw Error('CL_EPP_CHECKOUT_EDIT_DELIVERY_REQUIRED');
  }
}

module.exports = { id, root, api, assertScope, assertDelivery };
