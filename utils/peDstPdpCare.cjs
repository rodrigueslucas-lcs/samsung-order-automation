const { provePeCare } = require('../flows/pe/cartCare.cjs');
const { api, smbApi, site, shop } = require('./peDstPdpTrade.cjs');

const sku = 'SM-F731BLGAXXV';
const home = 'https://p6-pre-qa2.samsung.com/pe/';
const pdp = home + 'smartphones/galaxy-z-flip5/buy/';

function isWmcRedirect(location) {
  try {
    const target = new URL(location, pdp);
    return target.origin === new URL(pdp).origin && target.pathname === '/apps/samsung/login/content/login.html';
  } catch { return false; }
}

function assertScope(info, config, env = process.env) {
  if (!info.title.startsWith('SAM-25071 ') || info.retry || info.repeatEachIndex ||
      config.market !== 'PE' || config.environment !== 'S2' || config.baseUrl.href !== shop + '/pe/' ||
      config.cartUrl.href !== shop + '/pe/cart' || config.setupUrl.href !== shop + '/getcookie.html' ||
      env.TEST_MARKET !== 'PE' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.DST_ENVIRONMENT !== 'S2' || env.DST_PRIORITY !== 'P2' || env.DST_DIRECT_ORDER_ID ||
      [env.ALLOW_PAYMENT_SUBMIT, env.ALLOW_ORDER_SUBMIT, env.ALLOW_PROFILE_WRITE,
        env.ALLOW_REWARDS_REDEEM, env.ALLOW_CRONJOB_RUN].some(v => v === '1')) {
    throw Error('PE_PDP_CARE_REQUIRES_GUEST_S2');
  }
}

function isAdd(request) {
  const url = new URL(request.url());
  return request.method() === 'POST' && [api, smbApi].includes(url.origin) &&
    url.pathname === site + 'addToCart/multi/';
}

function identifyPlan(html, text) {
  const codes = new Set(html.match(/\bP-[A-Z0-9]+(?:-[A-Z0-9]+)*\b/g) || []);
  const prices = Array.from(text.matchAll(/S\/\s*(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?!\d)/g),
    m => Number(m[1].replaceAll(',', '') + '.' + m[2]));
  if (codes.size !== 1 || prices.length !== 1 || !Number.isFinite(prices[0]) || prices[0] <= 0) {
    throw Error('BLOCKED: PE_PDP_CARE_UNIQUE_PLAN_AND_PEN_QUOTE_REQUIRED');
  }
  return { planSku: [...codes][0], price: prices[0] };
}

function emptyCart(cart) {
  if (!Array.isArray(cart?.entries) || !cart.code || cart.entries.length || cart.totalUnitCount > 0 ||
      cart.externalServiceEntries?.length || cart.appliedVouchers?.length || cart.hasTradeIn || cart.hasTradeUp) {
    throw Error('BLOCKED: PE_PDP_CARE_EXISTING_OR_UNKNOWN_CART_PRESERVED');
  }
  return cart.code;
}

function persisted(cart, originalCode, quote) {
  const phone = cart?.entries?.find(row => !row.isServiceEntry && row.product?.code === sku);
  if (!originalCode || originalCode !== cart?.code || !phone || phone.giveAway ||
      phone.selectedAddedServices?.length !== 1 || !(phone.totalPrice?.value > 0) ||
      cart.externalServiceEntries?.length || cart.appliedVouchers?.length ||
      !/^P-[A-Z0-9-]+$/.test(quote.planSku)) {
    throw Error('PE_PDP_CARE_PHONE_AND_PLAN_REQUIRED');
  }
  return provePeCare(cart, sku, quote, phone.totalPrice);
}

module.exports = { sku, home, pdp, isWmcRedirect, assertScope, isAdd, identifyPlan, emptyCart, persisted };
