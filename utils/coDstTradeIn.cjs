const { randomInt } = require('node:crypto');
const { verifyAddonLines } = require('./cartAddons.cjs');
const { matchesCartUnits } = require('./dstEppCartCount.cjs');
const { isFinancialSubmission } = require('./dstPilot.cjs');

const pdpId = 'SAM-24891';
const cartId = 'SAM-24894';
const shop = 'https://stg2.shop.samsung.com';
const pdp = 'https://p6-pre-qa2.samsung.com/co/smartphones/galaxy-s26/buy/';
const apis = ['https://s2-api-cdn.ecom-stg.samsung.com', 'https://s2-smb-api-cdn.ecom-stg.samsung.com'];
const site = '/tokocommercewebservices/v2/co/';
const current = site + 'users/current/carts/';
const phone = /^SM-[A-Z0-9]+LTC$/;
const cartSku = 'SM-A556ELBMLTC';

// Local S2 only. Use a synthetic test prefix and compute the Luhn check digit.
function testImei() {
  const body = '00' + String(randomInt(1e12)).padStart(12, '0');
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[i]) * (i % 2 ? 2 : 1);
    sum += digit > 9 ? digit - 9 : digit;
  }
  return body + (10 - sum % 10) % 10;
}

function scope(id, info, cfg, env = process.env) {
  if (![cartId, pdpId].includes(id) || !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      env.DST_DIRECT_TRADE_ID !== id || env.TEST_MARKET !== 'CO' || env.TEST_STORE !== 'BASE_STORE' ||
      env.TEST_SUITE !== 'DST' || env.DST_PRIORITY !== 'P2' || env.DST_ENVIRONMENT !== 'S2' ||
      env.ENVIRONMENT !== 'S2' || env.CO_QST_ENVIRONMENT !== 'S2' || cfg.environment !== 'S2' ||
      cfg.baseUrl?.href !== shop + '/co/' || cfg.cartUrl?.href !== shop + '/co/cart' ||
      cfg.setupUrl?.href !== shop + '/getcookie.html' || (env.CO_AUTH_SLOT || 'primary') !== 'primary' ||
      env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' || env.PW_VIDEO !== '0' || env.PW_TRACE !== '0' ||
      env.PWDEBUG || env.DEBUG || env.CI || env.JENKINS_URL || !env.AUTH_MARKET_LEASE ||
      env.AUTH_MARKET_LEASE_MARKET !== 'co' || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
      ['ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'PROFILE_WRITE', 'REWARDS_REDEEM', 'CRONJOB_RUN']
        .some(key => env['ALLOW_' + key] !== '0')) throw Error('BLOCKED: CO_TRADE_DIRECT_PRIVATE_S2_REQUIRED');
  if (id === cartId && (!phone.test(cfg.sku) || cfg.pdpUrl?.href !== shop + '/co/p/' + cfg.sku)) {
    throw Error('BLOCKED: CO_TRADE_PHONE_REQUIRED');
  }
  if (!env.CO_TRADE_IN_IMEI) return testImei();
  if (!/^\d{15}$/.test(env.CO_TRADE_IN_IMEI)) throw Error('BLOCKED: CO_TRADE_IN_IMEI_REQUIRED');
  return env.CO_TRADE_IN_IMEI;
}

function requireEmpty(cart) {
  if (!cart?.code || !matchesCartUnits(cart, 0) ||
      cart.hasTradeIn || cart.hasTradeUp || cart.externalServiceEntries?.length) {
    throw Error('BLOCKED: CO_TRADE_EMPTY_CART_REQUIRED_EXISTING_ITEMS_PRESERVED');
  }
}

function requirePhone(cart, code, sku) {
  if (!code || cart?.code !== code || !phone.test(sku) || !matchesCartUnits(cart, 1) ||
      !Number.isInteger(cart.entries?.[0]?.entryNumber) || cart.entries[0].entryNumber < 0) {
    throw Error('CO_TRADE_CART_OR_SOURCE_CHANGED');
  }
  verifyAddonLines(cart, sku, null, 'CO');
  return cart.entries[0];
}

function requireOffer(cart, code, sku) {
  const row = requirePhone(cart, code, sku);
  if (cart.hasTradeIn || cart.hasTradeUp || row.selectedAddedServices?.length || cart.externalServiceEntries?.length ||
      !row.availableServices?.some(service => service.serviceCategory?.code === 'tradein')) {
    throw Error('BLOCKED: CO_TRADE_IN_OFFER_REQUIRED');
  }
  return row.entryNumber;
}

function proveService(cart, code, sku, entry) {
  const row = requirePhone(cart, code, sku);
  const service = row.selectedAddedServices?.[0];
  const linked = cart.externalServiceEntries?.[0];
  if ((entry !== undefined && entry !== row.entryNumber) || cart.hasTradeIn !== true || cart.hasTradeUp ||
      row.selectedAddedServices?.length !== 1 || cart.externalServiceEntries?.length !== 1 ||
      service?.serviceType !== 'TRADE_IN' || linked?.serviceType !== 'TRADE_IN' ||
      service.quantity !== 1 || linked.quantity !== 1 || !service.serviceProduct?.code ||
      service.serviceProduct.code !== linked.serviceProduct?.code || linked.orderEntry?.entryNumber !== row.entryNumber ||
      linked.orderEntry.product?.code !== sku) throw Error('CO_TRADE_SERVICE_LINKAGE_REQUIRED');
  return { sku, currency: 'COP', service: 'TRADE_IN', persisted: true };
}

// Permit one add and, only in the cart case, one service attachment to the
// exact paid line. Never log requests, assessment answers or device identifiers.
function guard(id, cfg) {
  const navigation = [cfg.setupUrl.href, cfg.baseUrl.href, cfg.cartUrl.href, id === pdpId ? pdp : cfg.pdpUrl.href];
  let code, action, assessment = false, denied = false;
  function allowed(request, mainDocument) {
    const method = request.method(), url = new URL(request.url());
    if (url.username || url.password || (mainDocument && !navigation.includes(url.origin + url.pathname)) ||
        url.hostname === 'account.samsung.com' || /storedomain\/setdata|\/(?:logout|login|checkout)(?:\/|$)/i.test(url.pathname) ||
        isFinancialSubmission(method, url.href)) return false;
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;
    if (/backoffice|cronjobs?|\/addresses(?:\/|$)/i.test(url.pathname)) return false;
    if (!url.pathname.startsWith('/tokocommercewebservices/')) return true;
    // The empty cart requests recommendations before its cart code is bound.
    if (!denied && method === 'POST' && apis.includes(url.origin) &&
        url.pathname === site + 'recommendation/users/current/getProductRecommendations') return true;
    if (denied || !code || method !== 'POST' || ![...apis, shop].includes(url.origin) || !url.pathname.startsWith(site)) return false;
    const path = url.pathname.replace(/\/$/, '');
    if (assessment && (new RegExp('^' + site + '[^/]+/assessment/TRADE_IN$').test(path) ||
        [code, 'current'].some(key => path === current + key + '/assessment/TRADE_IN/json'))) return true;
    if (!action || !apis.includes(url.origin)) return false;
    if (id === pdpId) {
      if (path !== site + 'addToCart/multi') return false;
    } else {
      const suffix = action.entry === undefined ? '/entries' : '/entries/' + action.entry + '/services';
      if (![code, 'current'].some(key => path === current + key + suffix)) return false;
      if (action.entry === undefined) {
        let data;
        try { data = request.postDataJSON(); } catch { return false; }
        if (data?.product?.code !== cfg.sku || data.quantity !== 1) return false;
      }
    }
    action.request = request;
    action = null;
    return true;
  }
  return {
    bind(cart) { requireEmpty(cart); code = cart.code; },
    assess() { assessment = true; },
    arm(entry) { action = { entry }; return action; },
    allow(request, mainDocument) {
      const ok = allowed(request, mainDocument);
      if (!ok) denied = true;
      return ok;
    },
    verify() { if (denied) throw Error('CO_TRADE_UNEXPECTED_REQUEST_BLOCKED'); },
  };
}

module.exports = { pdpId, cartId, pdp, apis, current, phone, cartSku, scope, requireEmpty, requireOffer, proveService, guard };
