const { requireEmptyCart, requirePurchase } = require('./peDstEppReceipt.cjs');
const { verifyAddonLines } = require('./cartAddons.cjs');

const root = 'https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/';
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe_membership_vip/';

function assertScope(config, info, id, env = process.env) {
  if (!['SAM-25118', 'SAM-25119', 'SAM-25120', 'SAM-25121'].includes(id) || !info.title.startsWith(id + ' ') ||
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
  if (id === 'SAM-25119' && (env.ALLOW_PROFILE_WRITE === '1' || env.ALLOW_REWARDS_REDEEM === '1' ||
      env.ALLOW_CRONJOB_RUN === '1' || env.DST_DIRECT_ORDER_ID)) {
    throw Error('PE_EPP_CART_NON_FINANCIAL_S2_VIP_REQUIRED');
  }
  if (id === 'SAM-25119' && !/^SM-[A-Z0-9]+$/.test(config.sku)) {
    throw Error('BLOCKED: PE_EPP_TRADE_IN_PHONE_REQUIRED');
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

function requireTradeInOffer(before, sku) {
  checkSource(before, sku, before.code);
  const line = before.entries[0];
  if (before.hasTradeIn || before.hasTradeUp || !line.availableServices?.some(s => s.serviceCategory?.code === 'tradein')) {
    throw Error('BLOCKED: PE_EPP_TRADE_IN_OFFER_REQUIRED');
  }
  return line;
}

function proveTradeIn(before, after, sku) {
  const original = requireTradeInOffer(before, sku);
  verifyAddonLines(after, sku, null, 'PE');
  const row = after.entries[0];
  const selected = row.selectedAddedServices?.[0];
  const external = after.externalServiceEntries?.[0];
  const code = selected?.serviceProduct?.code;
  if (after.code !== before.code || row.entryNumber !== original.entryNumber ||
      after.hasTradeIn !== true || after.hasTradeUp || row.selectedAddedServices?.length !== 1 ||
      after.externalServiceEntries?.length !== 1 || selected?.serviceType !== 'TRADE_IN' ||
      external?.serviceType !== 'TRADE_IN' || selected.quantity !== 1 || external.quantity !== 1 ||
      typeof code !== 'string' || !code.trim() || external.serviceProduct?.code !== code ||
      external.orderEntry?.entryNumber !== row.entryNumber || external.orderEntry?.product?.code !== sku) {
    throw Error('PE_EPP_TRADE_IN_LINKAGE_REQUIRED');
  }
  return { sku, service: 'TRADE_IN', serviceSku: code, quantity: 1, currency: 'PEN', persisted: true };
}

function tradeInRemoval(main) {
  const remove = main.getByRole('button', { name: /^(?:Remove|Eliminar) Plan Canje Galaxy$/i });
  return { remove, icon: remove.locator('mat-icon[svgicon="icon-regular-action-remove"] svg:visible') };
}

module.exports = { api, assertScope, checkEmpty, checkSource, matchesCartAction,
  requireTradeInOffer, proveTradeIn, tradeInRemoval };
