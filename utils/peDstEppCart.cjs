const { requireEmptyCart, requirePurchase } = require('./peDstEppReceipt.cjs');
const { verifyAddonLines } = require('./cartAddons.cjs');

const root = 'https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/';
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe_membership_vip/';

function assertScope(config, info, id, env = process.env) {
  if (!['SAM-25118', 'SAM-25120', 'SAM-25121'].includes(id) || !info.title.startsWith(id + ' ') ||
      info.retry || info.repeatEachIndex || env.DST_ENVIRONMENT !== 'S2' ||
      env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1' ||
      config.environment !== 'S2' || config.market !== 'PE' || config.authSlot !== 'primary' ||
      config.program !== 'pe_membership_vip' || (config.apiSite && config.apiSite !== config.program) ||
      config.rootUrl?.href !== root || config.cartUrl?.href !== root + 'cart') {
    throw Error('PE_EPP_CART_NON_FINANCIAL_S2_VIP_REQUIRED');
  }
  if (!/^[A-Z0-9-]+$/.test(config.sku || '') || config.pdpUrl?.href !== root + 'p/' + config.sku) {
    throw Error('BLOCKED: PE_EPP_CART_PRODUCT_REQUIRED');
  }
  if (id === 'SAM-25121' && !/^(?:UN|QN)\d{2}[A-Z0-9]+XPE$/.test(config.sku)) {
    throw Error('BLOCKED: PE_EPP_ECOCANJE_TV_REQUIRED');
  }
}

function checkEmpty(cart) {
  const code = requireEmptyCart(cart);
  if (!code || (cart.totalUnitCount != null && cart.totalUnitCount !== 0) || cart.externalServiceEntries?.length) {
    throw Error('BLOCKED: PE_EPP_EMPTY_IDENTIFIED_CART_REQUIRED');
  }
  return code;
}

function checkSource(cart, sku, code) {
  requirePurchase(cart, sku, code);
  verifyAddonLines(cart, sku, null, 'PE');
  const index = cart.entries[0].entryNumber;
  if (!code || !Number.isInteger(index) || index < 0 || cart.externalServiceEntries?.length ||
      (cart.totalUnitCount != null && cart.totalUnitCount !== 1)) throw Error('PE_EPP_CART_SOURCE_INVALID');
}

function matchesCartAction(path, source, action) {
  const entry = source.entries[0].entryNumber;
  if (!['service', 'assessment'].includes(action) || !source.code || !Number.isInteger(entry) || entry < 0) return false;
  const endpoint = action === 'assessment' ? '/assessment/TRADE_UP/json' : '/entries/' + entry + '/services';
  return ['current', source.code].some(code => path === api + 'users/current/carts/' + code + endpoint);
}

module.exports = { api, assertScope, checkEmpty, checkSource, matchesCartAction };
