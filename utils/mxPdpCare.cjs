const home = 'https://p6-pre-qa2.samsung.com/mx/';
const pdp = home + 'smartphones/galaxy-s25/buy/';
const sku = 'SM-S936BZKMLTM';
const planSku = 'C390-MI-SCAS5AE0XXX';
const shop = 'https://stg2.shop.samsung.com';
const api = 'https://s2-api-cdn.ecom-stg.samsung.com';
const site = '/tokocommercewebservices/v2/mx/';

function assertScope(config, info) {
  if (config.country !== 'MX' || config.environment !== 'S2' ||
      config.baseUrl.href !== shop + '/mx/' || config.cartUrl.href !== shop + '/mx/cart' ||
      config.bootstrapUrl.href !== shop + '/getcookie.html' || config.sku !== sku ||
      !info.title.startsWith('SAM-24981 ') || info.retry || info.repeatEachIndex) {
    throw Error('MX_PDP_CARE_REQUIRES_SINGLE_S2_VARIANT');
  }
}

function emptyCart(cart) {
  if (!cart?.code || !Array.isArray(cart.entries) || cart.entries.length || cart.totalUnitCount > 0 ||
      cart.externalServiceEntries?.length || cart.appliedVouchers?.length || cart.hasTradeIn || cart.hasTradeUp) {
    throw Error('BLOCKED: MX_PDP_CARE_EXISTING_OR_UNKNOWN_CART_PRESERVED');
  }
  return cart.code;
}

function isAdd(req) {
  const url = new URL(req.url());
  if (req.method() !== 'POST' || url.origin !== api || url.pathname !== site + 'addToCart/multi/') return false;
  const codes = (req.postData() || '').match(/\b(?:SM-|C390-)[A-Z0-9-]+\b/g) || [];
  return codes.includes(sku) && codes.includes(planSku) && codes.every(code => [sku, planSku].includes(code));
}

function quote(text) {
  const prices = [...text.matchAll(/\$\s*([\d,]+\.\d{2})\s*\/mensual/gi)];
  const amount = Number(prices[0]?.[1].replaceAll(',', ''));
  if (prices.length !== 1 || !Number.isFinite(amount) || amount <= 0) throw Error('MX_PDP_CARE_MONTHLY_QUOTE_REQUIRED');
  return { sku, planSku, quoted: amount };
}

function matchRemoval(entry) {
  if (!Number.isInteger(entry) || entry < 0) throw Error('MX_CARE_PHONE_ENTRY_REQUIRED');
  return request => {
    const url = new URL(request.url());
    return request.method() === 'DELETE' && url.origin === 'https://s2-smb-api-cdn.ecom-stg.samsung.com' &&
      url.pathname === site + 'users/current/carts/current/entries/' + entry;
  };
}

module.exports = { matchRemoval, home, pdp, api, site, sku, planSku, assertScope, emptyCart, isAdd, quote };
