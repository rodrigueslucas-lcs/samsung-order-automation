const { isFinancialSubmission } = require('./dstPilot.cjs');
const { matchesCartUnits } = require('./dstEppCartCount.cjs');

const id = 'SAM-24973';
const root = 'https://stg2.shop.samsung.com/mx/';
const current = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/mx/users/current';

function assertRun(info, cfg, env = process.env) {
  if (env.DST_DIRECT_MX_SUMMARY_ID !== id || env.DST_MX_SUMMARY_IDENTITY !== 'registered' ||
      !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      env.TEST_MARKET !== 'MX' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.DST_PRIORITY !== 'P2' || env.DST_ENVIRONMENT !== 'S2' || env.ENVIRONMENT !== 'S2' ||
      env.MX_QST_ENVIRONMENT !== 'S2' || env.MX_AUTH_AUTO_RENEW !== '0' ||
      (env.MX_AUTH_SLOT || 'primary') !== 'primary' || !env.AUTH_MARKET_LEASE ||
      env.AUTH_MARKET_LEASE_MARKET !== 'mx' || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
      env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG || env.DEBUG || env.PWDEBUG ||
      env.PW_TRACE !== '0' || env.PW_VIDEO !== '0' || env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' ||
      ['PROFILE_WRITE', 'ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'REWARDS_REDEEM', 'CRONJOB_RUN']
        .some(key => env['ALLOW_' + key] !== '0') ||
      cfg.environment !== 'S2' || cfg.baseUrl.href !== root || cfg.cartUrl.href !== root + 'cart' ||
      cfg.bootstrapUrl.href !== 'https://stg2.shop.samsung.com/getcookie.html' ||
      !/^[A-Z0-9-]+$/.test(cfg.sku) || cfg.pdpUrl.href !== root + 'p/' + cfg.sku) {
    throw Error('BLOCKED: MX_REGISTERED_SUMMARY_DIRECT_S2_REQUIRED');
  }
}

// Preserve existing contents. A matching product is read-only, and only a
// proven empty cart can be armed for one UI add. No reset, removal or retry.
function cartAction(cart, sku, original) {
  if (!cart?.code || (original && cart.code !== original) || !Array.isArray(cart.entries) ||
      !matchesCartUnits(cart, cart.entries.length) ||
      cart.appliedVouchers?.length || cart.externalServiceEntries?.length || cart.hasTradeIn ||
      cart.hasTradeUp || cart.appliedRewardsPoints > 0) throw Error('BLOCKED: MX_SUMMARY_CART_PRESERVED');
  if (!cart.entries.length && !original) return 'ADD';
  const [row] = cart.entries;
  if (cart.entries.length !== 1 || row?.product?.code !== sku || row.quantity !== 1 || row.giveAway ||
      row.serviceEntry || row.isHideForDisplay || row.selectedAddedServices?.length ||
      cart.totalPrice?.currencyIso !== 'MXN' || !(cart.totalPrice.value > 0)) {
    throw Error('BLOCKED: MX_SUMMARY_CART_PRESERVED');
  }
  return 'READ';
}

function guard(sku) {
  let armed = false, code, added, denied = false;
  return {
    arm(cart) {
      if (denied || armed || added || cartAction(cart, sku) !== 'ADD') throw Error('MX_SUMMARY_SINGLE_ADD_REQUIRED');
      code = cart.code;
      armed = true;
    },
    allow(request) {
      const method = request.method(), url = new URL(request.url());
      if (url.hostname === 'account.samsung.com' || /\/(?:checkout|login|logout|backoffice|cronjobs?)(?:\/|$)/i.test(url.pathname) ||
          isFinancialSubmission(method, url.href)) {
        denied = true;
        return false;
      }
      if (['GET', 'HEAD', 'OPTIONS'].includes(method) || !url.pathname.startsWith('/tokocommercewebservices/')) return true;
      if (!denied && armed && method === 'POST' && ['current', code].some(key =>
        url.origin + url.pathname.replace(/\/$/, '') === current + '/carts/' + key + '/entries')) {
        let body;
        try { body = request.postDataJSON(); } catch { /* refuse malformed requests */ }
        if (body?.product?.code === sku && body.quantity === 1) {
          armed = false;
          added = request;
          return true;
        }
      }
      denied = true;
      return false;
    },
    matches: response => Boolean(added && response.request() === added),
    verify() {
      if (denied || armed) throw Error('MX_SUMMARY_UNEXPECTED_OR_MISSING_WRITE');
    },
  };
}

module.exports = { id, current, assertRun, cartAction, guard };
