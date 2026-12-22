const { isRegisteredUser } = require('./eppServerProof.cjs');
const { isFinancialSubmission } = require('./dstPilot.cjs');
const { matchesService } = require('./coDstEppCart.cjs');
const { phone, requireEmpty, requireOffer, proveService } = require('./coDstTradeIn.cjs');

const id = 'SAM-24937';
const program = 'co_epp_agre';
const shop = 'https://stg2.shop.samsung.com';
const root = shop + '/co/multistore/co_epp_agre/co_epp_agre/';
const origin = 'https://s2-smb-api-cdn.ecom-stg.samsung.com';
const site = '/tokocommercewebservices/v2/co_epp_agre/';
const current = origin + site + 'users/current';
const carts = current + '/carts/';

function scope(cfg, info, env = process.env) {
  if (cfg.market !== 'CO' || cfg.environment !== 'S2' || cfg.authSlot !== 'primary' ||
      cfg.program !== program || (cfg.apiSite && cfg.apiSite !== program) ||
      cfg.rootUrl?.href !== root || cfg.cartUrl?.href !== root + 'cart' ||
      !phone.test(cfg.sku) || cfg.pdpUrl?.href !== root + 'p/' + cfg.sku) {
    throw Error('BLOCKED: CO_EPP_TRADE_PRIMARY_PROGRAMME_PHONE_REQUIRED');
  }
  if (env.DST_DIRECT_TRADE_ID !== id || !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      env.TEST_MARKET !== 'CO' || env.TEST_STORE !== 'EPP' || env.TEST_SUITE !== 'DST' ||
      env.DST_PRIORITY !== 'P2' || env.DST_ENVIRONMENT !== 'S2' || env.ENVIRONMENT !== 'S2' ||
      !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== 'co' || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
      !env.EPP_LEASE_TOKEN || env.EPP_LEASE_TOKEN === env.AUTH_MARKET_LEASE ||
      env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' || env.PW_VIDEO !== '0' || env.PW_TRACE !== '0' ||
      env.DEBUG || env.PWDEBUG || env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG ||
      ['ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'PROFILE_WRITE', 'REWARDS_REDEEM', 'CRONJOB_RUN']
        .some(key => env['ALLOW_' + key] !== '0')) throw Error('BLOCKED: CO_EPP_TRADE_DIRECT_PRIVATE_S2_REQUIRED');
  if (!/^\d{15}$/.test(env.CO_TRADE_IN_IMEI || '')) throw Error('BLOCKED: CO_TRADE_IN_IMEI_REQUIRED');
}

function requirePrimary(user, expected, previousUid) {
  if (!expected?.trim() || !isRegisteredUser(user, expected) ||
      (user.email && user.email.trim().toLowerCase() !== expected.trim().toLowerCase()) ||
      (previousUid && user.uid !== previousUid)) throw Error('BLOCKED: CO_EPP_TRADE_PRIMARY_IDENTITY_REQUIRED');
  return user.uid;
}

// Bind both mutations to the cart read from this programme. No delete or
// quantity normalization is authorized, even on a failed assessment.
function guard(cfg) {
  let phase = 'read', empty, source, entry, pending;
  const allowedPages = [shop + '/getcookie.html', root, cfg.pdpUrl.href, cfg.cartUrl.href];
  function deny() {
    phase = 'denied';
    return false;
  }
  function arm(next) {
    phase = next;
    pending = {};
    return pending;
  }
  return {
    armProduct(cart) {
      if (phase !== 'read') throw Error('CO_EPP_TRADE_SINGLE_PRODUCT_REQUIRED');
      requireEmpty(cart);
      empty = cart;
      return arm('product');
    },
    assess(cart) {
      if (phase !== 'added') throw Error('CO_EPP_TRADE_UNPROVEN_ADD');
      entry = requireOffer(cart, empty.code, cfg.sku);
      source = cart;
      phase = 'assessment';
    },
    armService() {
      if (phase !== 'assessment') throw Error('CO_EPP_TRADE_OFFER_REQUIRED');
      return arm('service');
    },
    allow(request, mainDocument) {
      const method = request.method(), url = new URL(request.url());
      const path = url.origin + url.pathname;
      if (phase === 'denied' || url.username || url.password || url.hostname === 'account.samsung.com' ||
          (mainDocument && !allowedPages.includes(path)) || isFinancialSubmission(method, url.href) ||
          /\/(?:login|logout|checkout|backoffice|cronjobs?)(?:\/|$)/i.test(url.pathname)) return deny();
      if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;
      // Suppress telemetry without treating a blocked analytics beacon as a
      // failed cart operation. Never forward these unrelated POST bodies.
      if (method === 'POST' && !url.pathname.startsWith('/tokocommercewebservices/')) return false;
      if (method !== 'POST' || ![origin, shop].includes(url.origin)) return deny();
      if (phase === 'assessment' && (url.pathname === site + cfg.sku + '/assessment/TRADE_IN' ||
          ['current', empty.code].some(code =>
            url.pathname === site + 'users/current/carts/' + code + '/assessment/TRADE_IN/json'))) return true;
      if (!path.startsWith(carts)) return deny();
      const match = /^([^/]+)\/entries(?:\/(\d+)\/services)?\/?$/.exec(path.slice(carts.length));
      if (!match) return deny();
      if (phase === 'product' && !match[2] && ['current', empty.code].includes(match[1])) {
        let payload;
        try { payload = request.postDataJSON(); } catch { return deny(); }
        if (payload?.product?.code !== cfg.sku || payload.quantity !== 1) return deny();
        phase = 'added';
      } else if (phase === 'service' && matchesService(match[1], match[2], source, source.entries[0])) {
        phase = 'attached';
      } else return deny();
      pending.request = request;
      return true;
    },
    verify() {
      if (phase === 'denied') throw Error('CO_EPP_TRADE_UNEXPECTED_REQUEST_BLOCKED');
    },
    proof(cart) {
      if (phase !== 'attached') throw Error('CO_EPP_TRADE_SERVICE_POST_REQUIRED');
      return proveService(cart, empty.code, cfg.sku, entry);
    },
  };
}

module.exports = { id, current, scope, requirePrimary, requireEmpty, guard };
