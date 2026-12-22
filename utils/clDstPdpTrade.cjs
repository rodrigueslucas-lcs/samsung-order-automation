const { commerce, site, wmc, isAdd } = require('./clDstPdpServices.cjs');
const { isFinancialSubmission } = require('./dstPilot.cjs');
const { matchesCartUnits } = require('./dstEppCartCount.cjs');

const id = 'SAM-24800';
const sku = 'SM-S938BZKKLTL';
const pdp = wmc + '/cl/smartphones/galaxy-s25-ultra/buy/';
const current = site + 'users/current/carts/current';
const accessory = 'EF-QF741CTEGWW';
const storefront = 'https://stg2.shop.samsung.com';

function wmcCookies(cookies) {
  const host = new URL(pdp).hostname;
  return cookies.filter(cookie => cookie.domain.replace(/^\./, '') === host);
}

function scope(info, config, env = process.env) {
  if (!info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      config.market !== 'CL' || config.environment !== 'S2' || env.TEST_MARKET !== 'CL' ||
      env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' || env.DST_PRIORITY !== 'P2' ||
      env.DST_DIRECT_TRADE_ID !== id || env.DST_ENVIRONMENT !== 'S2' || env.ENVIRONMENT !== 'S2' ||
      env.CL_QST_ENVIRONMENT !== 'S2' || (env.CL_AUTH_SLOT || 'primary') !== 'primary' ||
      config.baseUrl?.href !== storefront + '/cl/' || config.cartUrl?.href !== storefront + '/cl/cart' ||
      config.setupUrl?.href !== storefront + '/getcookie.html' ||
      env.PW_TRACE !== '0' || env.PW_VIDEO !== '0' || env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' ||
      env.DEBUG || env.PWDEBUG || env.CI || env.JENKINS_URL || !env.AUTH_MARKET_LEASE ||
      env.AUTH_MARKET_LEASE_MARKET !== 'cl' || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
      ['ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'PROFILE_WRITE', 'CRONJOB_RUN', 'REWARDS_REDEEM']
        .some(key => env['ALLOW_' + key] !== '0')) throw Error('BLOCKED: CL_TRADE_DIRECT_PRIVATE_S2_REQUIRED');
  if (!/^[A-Za-z0-9]{8,15}$/.test(env.CL_QST_RECYCLE_SERIAL || '')) {
    throw Error('BLOCKED: CL_QST_RECYCLE_SERIAL_REQUIRED');
  }
}

function requireEmpty(cart) {
  if (!cart?.code || !matchesCartUnits(cart, 0) || cart.hasTradeIn || cart.hasTradeUp ||
      cart.externalServiceEntries?.length) throw Error('BLOCKED: CL_TRADE_EXISTING_CART_PRESERVED');
  return cart.code;
}

function allowedBundle(models) {
  const codes = String(models).split(',').map(value => value.trim());
  // The add-on CTA includes the selected service between phone and gift.
  if (codes[1] === 'trade-in') codes.splice(1, 1);
  if (codes[0] !== sku || codes.length > 2 || (codes.length === 2 && codes[1] !== accessory)) {
    throw Error('CL_TRADE_UNEXPECTED_BUYING_TOOL_BUNDLE');
  }
  return codes[1];
}

function cartProof(cart, code, extra) {
  const entries = cart?.entries;
  if (!code || cart?.code !== code || !Array.isArray(entries) || cart.hasTradeIn !== true || cart.hasTradeUp ||
      cart.externalServiceEntries?.length !== 1 || (extra && extra !== accessory) ||
      cart.totalPrice?.currencyIso !== 'CLP' || !Number.isFinite(cart.totalPrice.value) || cart.totalPrice.value <= 0) {
    throw Error('CL_TRADE_CART_UNPROVEN');
  }
  const products = entries.filter(row => !row.isServiceEntry);
  const parent = products.find(row => row.product?.code === sku);
  const gift = products.find(row => row.product?.code === extra);
  if (products.length !== (extra ? 2 : 1) || (extra && (gift?.quantity !== 1 || gift.selectedAddedServices?.length)) ||
      parent?.quantity !== 1 || parent.giveAway || !Number.isInteger(parent.entryNumber) || parent.entryNumber < 0 ||
      parent.selectedAddedServices?.length !== 1) throw Error('CL_TRADE_WRONG_PARENT');
  const link = cart.externalServiceEntries[0];
  const service = row => row?.serviceType === 'TRADE_IN' && row.quantity === 1 &&
    row.serviceProduct?.code === 'T-DEFAULT-TRADEIN';
  if (!service(parent.selectedAddedServices[0]) || !service(link) || link.provider !== 'PRODUCT-CL' ||
      link.orderEntry?.entryNumber !== parent.entryNumber || link.orderEntry?.product?.code !== sku ||
      link.discountAmount?.currencyIso !== 'CLP' || !Number.isFinite(link.discountAmount.value) ||
      link.discountAmount.value < 0) throw Error('CL_TRADE_LINK_UNPROVEN');
  return { sku, accessory: extra, service: 'TRADE_IN', quantity: 1, provider: 'PRODUCT-CL',
    currency: 'CLP', discount: link.discountAmount.value, total: cart.totalPrice.value };
}

function guard(config) {
  const pages = [pdp, config.setupUrl.href, config.baseUrl.href, config.cartUrl.href];
  let phase = 'read', denied = false, submitted;
  function allow(request, navigation = false) {
    const url = new URL(request.url());
    const method = request.method();
    if ((navigation && !pages.includes(url.origin + url.pathname)) || url.hostname === 'account.samsung.com' ||
        /storedomain\/setdata|\/(?:login|logout|checkout|orders|addresses|profile)(?:\/|$)/i.test(url.pathname) ||
        isFinancialSubmission(method, url.href)) return false;
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;
    if (!commerce.includes(url.origin) && url.origin !== storefront) return false;
    // Cart recommendations use POST for a read. Do not consume the one allowed add.
    if (!denied && method === 'POST' && commerce.includes(url.origin) &&
        url.pathname === site + 'recommendation/users/current/getProductRecommendations') return true;
    if (!denied && method === 'POST' && phase === 'assess' &&
        (url.pathname === current + '/assessment/TRADE_IN/json' ||
         new RegExp('^' + site + '[A-Za-z0-9_-]+/assessment/TRADE_IN$').test(url.pathname))) return true;
    if (!denied && phase === 'add' && isAdd(request)) {
      submitted = request;
      phase = 'done';
      return true;
    }
    denied = true;
    return false;
  }
  function verify() {
    if (denied) throw Error('CL_TRADE_UNEXPECTED_WRITE_NO_RETRY');
  }
  return {
    allow, verify,
    begin(cart) {
      verify();
      if (phase !== 'read') throw Error('CL_TRADE_INVALID_PHASE');
      const code = requireEmpty(cart);
      phase = 'assess';
      return code;
    },
    arm() {
      verify();
      if (phase !== 'assess') throw Error('CL_TRADE_ADD_ALREADY_ATTEMPTED');
      phase = 'add';
    },
    matches: response => !!submitted && response.request() === submitted,
  };
}

module.exports = { id, sku, pdp, site, current, commerce, wmcCookies, scope, allowedBundle, cartProof, guard };
