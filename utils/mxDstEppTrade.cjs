const { tradeUpContract } = require('./tvTradeUp.cjs');
const { resolveMxStorefrontScope } = require('./mxStorefrontScope.cjs');

const tv = tradeUpContract('MX');
const root = 'https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/';

function assertScope(config, title, id) {
  if (!['SAM-25027', 'SAM-25028'].includes(id) || !title.startsWith(id + ' ') ||
      config.environment !== 'S2' || config.market !== 'MX' || config.program !== 'pymesmx' ||
      config.authSlot !== 'primary' || config.rootUrl.href !== root || config.cartUrl.href !== root + 'cart') {
    throw Error('DST_MX_EPP_TRADE_SCOPE_REQUIRED');
  }
  const sku = config.sku;
  const valid = id === 'SAM-25027' ? tv.isTvSku(sku) : /^SM-[A-Z0-9]+LTM$/.test(sku);
  if (!valid || config.pdpUrl?.href !== root + 'p/' + sku) {
    throw Error('BLOCKED: DST_MX_EPP_TRADE_MATCHING_SKU_AND_PDP_REQUIRED');
  }
}

function source(cart, sku) {
  const line = cart.entries?.[0];
  if (typeof cart.code !== 'string' || !/^[A-Za-z0-9_-]+$/.test(cart.code) ||
      cart.entries?.length !== 1 || line?.product?.code !== sku || line.quantity !== 1 ||
      !Number.isInteger(line.entryNumber) || line.entryNumber < 0 || line.giveAway ||
      line.isServiceEntry || line.serviceEntry || cart.totalPrice?.currencyIso !== 'MXN' ||
      !Number.isFinite(cart.totalPrice.value) || cart.totalPrice.value <= 0) {
    throw Error('DST_MX_EPP_TRADE_SINGLE_PRODUCT_REQUIRED');
  }
  return line;
}

function verifyOffer(cart, sku, id) {
  const line = source(cart, sku);
  if (cart.hasTradeIn || cart.hasTradeUp || line.selectedAddedServices?.length || cart.externalServiceEntries?.length) {
    throw Error('DST_MX_EPP_TRADE_PREEXISTING_SERVICE');
  }
  if (id === 'SAM-25027') return tv.verifyOffer(cart, sku);
  if (id !== 'SAM-25028' || !/^SM-[A-Z0-9]+LTM$/.test(sku) ||
      !line.availableServices?.some(s => s.serviceCategory?.code === 'tradein')) {
    throw Error('DST_MX_EPP_TRADE_IN_OFFER_REQUIRED');
  }
  return line;
}

function verifyLinkedService(before, after, sku, id) {
  const original = verifyOffer(before, sku, id);
  const line = source(after, sku);
  if (before.code !== after.code || line.entryNumber !== original.entryNumber) {
    throw Error('DST_MX_EPP_TRADE_CART_CHANGED');
  }
  if (id === 'SAM-25027' && !after.hasTradeIn) return tv.verifyService(before, after, sku);
  const service = line.selectedAddedServices?.[0];
  const external = after.externalServiceEntries?.[0];
  const code = service?.serviceProduct?.code;
  if (id !== 'SAM-25028' || after.hasTradeIn !== true || after.hasTradeUp ||
      line.selectedAddedServices?.length !== 1 || after.externalServiceEntries?.length !== 1 ||
      service?.serviceType !== 'TRADE_IN' || external?.serviceType !== 'TRADE_IN' ||
      service.quantity !== 1 || external.quantity !== 1 || typeof code !== 'string' || !code.trim() ||
      external.serviceProduct?.code !== code || external.orderEntry?.entryNumber !== line.entryNumber ||
      external.orderEntry?.product?.code !== sku) throw Error('DST_MX_EPP_TRADE_IN_LINKAGE_REQUIRED');
  return { sku, service: 'TRADE_IN', serviceSku: code, quantity: 1 };
}

function serviceTarget(config, before, id) {
  const line = verifyOffer(before, config.sku, id);
  const { apiOrigin, cartPath } = resolveMxStorefrontScope(config.cartUrl, config);
  const carts = apiOrigin + cartPath.slice(0, -'current'.length);
  const suffix = '/entries/' + line.entryNumber + '/services';
  const paths = new Set(['current', before.code].map(cart => carts + cart + suffix));
  return request => request.method() === 'POST' && paths.has(request.url().split('?')[0]);
}

module.exports = { assertScope, verifyOffer, verifyLinkedService, serviceTarget };
