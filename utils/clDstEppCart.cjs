const tv = require('./clTradeUp.cjs');
const recycle = require('../flows/cl/recycleFlows.cjs');
const root = 'https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/';

function assertScope(config, info, id, env = process.env) {
  if (!['SAM-24845', 'SAM-24846', 'SAM-24847'].includes(id) || !info.title.startsWith(id + ' ') || info.retry ||
      config.market !== 'CL' || config.environment !== 'S2' || config.authSlot !== 'primary' ||
      config.program !== 'alianzas' || (config.apiSite && config.apiSite !== config.program) ||
      config.rootUrl.href !== root || config.cartUrl.href !== root + 'cart' || env.DST_ENVIRONMENT !== 'S2' ||
      env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1') {
    throw Error('CL_EPP_CART_REQUIRES_NON_FINANCIAL_S2_ALIANZAS');
  }
  if (!config.sku || config.pdpUrl?.href !== root + 'p/' + config.sku) {
    throw Error('BLOCKED: CL_EPP_CART_PRODUCT_REQUIRED');
  }
  if (id === 'SAM-24846' && !tv.isTvSku(config.sku)) {
    throw Error('BLOCKED: CL_EPP_TRADE_UP_REQUIRES_TV_SKU_AND_PDP');
  }
  if (id === 'SAM-24847' && config.sku !== recycle.APPROVED_SKU) {
    throw Error('BLOCKED: CL_EPP_TRADE_IN_REQUIRES_APPROVED_SKU_AND_PDP');
  }
}

module.exports = { assertScope };
