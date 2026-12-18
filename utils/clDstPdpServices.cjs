const { clCareEvidence } = require('../flows/cl/careFlows.cjs');

const wmc = 'https://p6-pre-qa2.samsung.com';
const shop = 'https://stg2.shop.samsung.com';
const commerce = ['https://s2-api-cdn.ecom-stg.samsung.com', 'https://s2-smb-api-cdn.ecom-stg.samsung.com'];
const site = '/tokocommercewebservices/v2/cl/';
const officialSku = 'SM-S938BZBOMEA';

function scope(info, config, env = process.env) {
  const id = info.title.split(' ')[0];
  if (id !== 'SAM-24801' || info.retry || info.repeatEachIndex || config.market !== 'CL' || config.environment !== 'S2' ||
      env.DST_ENVIRONMENT !== 'S2' || env.TEST_MARKET !== 'CL' || env.TEST_STORE !== 'BASE_STORE' ||
      env.TEST_SUITE !== 'DST' || env.DST_PRIORITY !== 'P2' ||
      [env.ALLOW_PAYMENT_SUBMIT, env.ALLOW_ORDER_SUBMIT, env.ALLOW_PROFILE_WRITE].some(v => v === '1') ||
      config.cartUrl.href !== shop + '/cl/cart' || config.baseUrl.href !== shop + '/cl/' ||
      config.setupUrl.href !== shop + '/getcookie.html') throw Error('CL_PDP_SERVICE_REQUIRES_GUEST_S2');
  const pdp = wmc + '/cl/smartphones/galaxy-s25-ultra/buy/';
  const sku = env.CL_DST_CARE_SKU || officialSku;
  if (sku !== officialSku && sku !== 'SM-S938BZKKLTL') throw Error('CL_PDP_SERVICE_WRONG_VARIANT');
  return { id, pdp, sku, officialSku };
}

function isAdd(request) {
  const url = new URL(request.url());
  return request.method() === 'POST' && commerce.includes(url.origin) && url.pathname === site + 'addToCart/multi/';
}

function carePrice(text) {
  const price = text.trim().match(/(?:^|\s)o\s+\$\s*([1-9]\d{0,2}(?:\.\d{3})+)$/);
  if (!price) throw Error('CL_PDP_CARE_FULL_PRICE_REQUIRED');
  return Number(price[1].replaceAll('.', ''));
}

function cartSnapshot(cart, fixture, before) {
  if (!Array.isArray(cart?.entries)) throw Error('CL_PDP_SERVICE_CART_READ_REQUIRED');
  if (before) {
    if (cart.entries.length || cart.totalUnitCount > 0 || cart.externalServiceEntries?.length || cart.hasTradeIn) {
      throw Error('BLOCKED: CL_PDP_SERVICE_EXISTING_CART_PRESERVED');
    }
    return;
  }
  const source = cart.entries.filter(row => !row.isServiceEntry && !row.giveAway);
  const parent = source[0];
  if (source.length !== 1 || parent.product?.code !== fixture.sku || parent.quantity !== 1 ||
      cart.totalPrice?.currencyIso !== 'CLP' || !(cart.totalPrice.value > 0) ||
      parent.selectedAddedServices?.length !== 1) throw Error('CL_PDP_SERVICE_EXPECTED_ONE_PRODUCT_AND_SERVICE');
  const selected = parent.selectedAddedServices[0];
  const planSku = selected.serviceProduct?.code;
  if (!/^P-[A-Z0-9-]+$/.test(planSku)) throw Error('CL_PDP_CARE_PLAN_REQUIRED');
  const proof = clCareEvidence(cart, { sku: fixture.sku, planSku });
  if (proof.servicePrice !== fixture.carePrice) throw Error('CL_PDP_CARE_PRICE_MISMATCH');
  return proof;
}

module.exports = { scope, cartSnapshot, isAdd, carePrice, wmc, commerce, site };
