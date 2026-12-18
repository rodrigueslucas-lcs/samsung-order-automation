const root = 'https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/';

function assertScope(config, info, env = process.env) {
  if (!info.title.startsWith('SAM-25124 ') || config.market !== 'PE' || config.environment !== 'S2' ||
      config.authSlot !== 'primary' || config.program !== 'pe_membership_vip' || config.rootUrl.href !== root ||
      config.cartUrl.href !== root + 'cart' || env.DST_ENVIRONMENT !== 'S2' ||
      env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1') {
    throw Error('PE_EPP_DESKTOP_REQUIRES_NON_FINANCIAL_S2_VIP');
  }
  if (!config.sku || config.pdpUrl?.href !== root + 'p/' + config.sku) {
    throw Error('BLOCKED: PE_EPP_DESKTOP_PRODUCT_REQUIRED');
  }
}

module.exports = { assertScope };
