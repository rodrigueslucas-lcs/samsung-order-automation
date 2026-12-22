const { verifyAddonLines } = require('./cartAddons.cjs');
const { matchesCartUnits } = require('./dstEppCartCount.cjs');
const { assertEmptyCart } = require('../flows/co/dstEppReceipt.cjs');
const tv = require('./tvTradeUp.cjs').tradeUpContract('CO');

const root = 'https://stg2.shop.samsung.com/co/multistore/co_epp_agre/co_epp_agre/';

function assertScope(config, info, id, env = process.env) {
  if (!['SAM-24935','SAM-24936','SAM-24938'].includes(id) || !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      env.DST_ENVIRONMENT !== 'S2' || env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1' ||
      config.environment !== 'S2' || config.market !== 'CO' || config.authSlot !== 'primary' ||
      config.program !== 'co_epp_agre' || (config.apiSite && config.apiSite !== config.program) ||
      config.rootUrl?.href !== root || config.cartUrl?.href !== root + 'cart') {
    throw Error('CO_EPP_CART_NON_FINANCIAL_S2_REQUIRED');
  }
  if (!/^[A-Z0-9-]+$/.test(config.sku || '') || config.pdpUrl?.href !== root + 'p/' + config.sku) {
    throw Error('BLOCKED: CO_EPP_CART_PRODUCT_REQUIRED');
  }
  if (id === 'SAM-24936' && !tv.isTvSku(config.sku)) throw Error('BLOCKED: CO_EPP_TRADE_UP_TV_REQUIRED');
  if (id === 'SAM-24938') {
    const plan = env.DST_CO_EPP_CARE_PLAN_SKU;
    if (!/^P-GT-[A-Z0-9-]+$/.test(plan || '') || plan === config.sku || tv.isTvSku(config.sku)) {
      throw Error('BLOCKED: CO_EPP_CARE_COMPATIBLE_DEVICE_AND_DST_CO_EPP_CARE_PLAN_SKU_REQUIRED');
    }
    return { ...config, scPlusPlanSku:plan };
  }
  return config;
}

function assertSource(cart, sku, empty) {
  assertEmptyCart(empty);
  if (!empty.code || cart?.code !== empty.code || !matchesCartUnits(cart, 1)) {
    throw Error('CO_EPP_CART_SOURCE_NOT_PROVEN');
  }
  verifyAddonLines(cart, sku, null, 'CO');
}

function matchesService(code, entry, cart, source) {
  return Boolean(cart.code && (code === 'current' || code === cart.code) &&
    Number.isInteger(source.entryNumber) && entry === String(source.entryNumber));
}

module.exports = { assertScope, assertSource, matchesService };
