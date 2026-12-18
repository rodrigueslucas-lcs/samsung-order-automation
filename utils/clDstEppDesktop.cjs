const layout = require('./dstEppDesktop.cjs');

const root = 'https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/';

function assertScope(config, info, env = process.env) {
  if (!info.title.startsWith('SAM-24850 ') || config.market !== 'CL' || config.environment !== 'S2' ||
      config.authSlot !== 'primary' || config.program !== 'alianzas' || config.rootUrl.href !== root ||
      config.cartUrl.href !== root + 'cart' || env.DST_ENVIRONMENT !== 'S2' ||
      env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1') {
    throw Error('CL_EPP_DESKTOP_REQUIRES_NON_FINANCIAL_S2_ALIANZAS');
  }
  if (!config.sku || !config.pdpUrl?.href.startsWith(root + 'p/')) {
    throw Error('BLOCKED: CL_EPP_DESKTOP_PRODUCT_REQUIRED');
  }
}

module.exports = { assertScope, findings: layout.findings, validateJourney: rows => layout.validateJourney(rows, 'CL') };
