const pdp = 'https://p6-pre-qa2.samsung.com/pe/smartphones/galaxy-s25/buy/';
const shop = 'https://stg2.shop.samsung.com';
const api = 'https://s2-api-cdn.ecom-stg.samsung.com';
const smbApi = 'https://s2-smb-api-cdn.ecom-stg.samsung.com';
const site = '/tokocommercewebservices/v2/pe/';
const sku = 'SM-S931BDBMLTP';

function scope(info, config, env = process.env) {
  if (!info.title.startsWith('SAM-25072 ') || info.retry !== 0 || env.DST_ENVIRONMENT !== 'S2' ||
      config.environment !== 'S2' || config.baseUrl.href !== shop + '/pe/' ||
      config.setupUrl.href !== shop + '/getcookie.html' || config.cartUrl.href !== shop + '/pe/cart' ||
      ['ALLOW_ORDER_SUBMIT', 'ALLOW_PAYMENT_SUBMIT', 'ALLOW_PROFILE_WRITE'].some(key => env[key] === '1')) {
    throw Error('PE_PDP_TRADE_REQUIRES_NON_FINANCIAL_S2');
  }
}

function operation(method, value) {
  const url = new URL(value);
  if (method !== 'POST') return null;
  if (url.origin === api && /^\/tokocommercewebservices\/v2\/pe\/[^/]+\/assessment\/TRADE_IN$/.test(url.pathname)) return 'questions';
  if (url.origin === shop && url.pathname === site + 'users/current/carts/current/assessment/TRADE_IN/json') return 'assessment';
  if ([api, smbApi].includes(url.origin) && url.pathname === site + 'addToCart/multi/') return 'add';
  return null;
}

function cartSnapshot(cart, phase) {
  const entries = cart?.entries;
  if (!Array.isArray(entries)) throw Error('PE_PDP_TRADE_ITEMS_REQUIRED');
  if (phase === 'before') {
    if (entries.length || cart.totalUnitCount > 0) throw Error('BLOCKED: PE_PDP_TRADE_EXISTING_CART_PRESERVED');
    return;
  }
  const paid = entries.filter(row => !row.giveAway);
  if (phase !== 'after' || paid.length !== 1 || paid[0].product?.code !== sku || paid[0].quantity !== 1) {
    throw Error('PE_PDP_TRADE_SKU_NOT_PERSISTED');
  }
}

module.exports = { pdp, shop, site, sku, api, smbApi, scope, operation, cartSnapshot };
