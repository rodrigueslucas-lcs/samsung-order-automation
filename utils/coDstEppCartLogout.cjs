const { assertEmptyCart } = require('../flows/co/dstEppReceipt.cjs');
const { isRegisteredUser } = require('./eppServerProof.cjs');
const login = require('../flows/smb/dstEppLogin.cjs').forMarket('CO');

const id = 'SAM-24939';
const root = 'https://stg2.shop.samsung.com/co/multistore/co_epp_agre/co_epp_agre/';
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co_epp_agre/users/current';

function assertRun(config, info, env = process.env) {
  if (!info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      env.DST_DIRECT_LOGIN_ID !== id || env.TEST_MARKET !== 'CO' || env.TEST_STORE !== 'EPP' ||
      env.TEST_SUITE !== 'DST' || env.DST_PRIORITY !== 'P2' || env.DST_ENVIRONMENT !== 'S2' ||
      env.ENVIRONMENT !== 'S2' || env.BROWSER_MODE !== 'headed' || env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' ||
      !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== 'co' || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
      !env.EPP_LEASE_TOKEN || env.EPP_LEASE_TOKEN === env.AUTH_MARKET_LEASE ||
      env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG || env.PWDEBUG ||
      env.PW_TRACE === '1' || env.PW_VIDEO === '1' ||
      ['PROFILE_WRITE', 'ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'REWARDS_REDEEM', 'CRONJOB_RUN']
        .some(key => env['ALLOW_' + key] === '1')) throw Error('BLOCKED: CO_EPP_SWITCH_DIRECT_HEADED_S2_REQUIRED');
  if (config.market !== 'CO' || config.environment !== 'S2' || config.authSlot !== 'primary' ||
      config.program !== 'co_epp_agre' || config.apiSite && config.apiSite !== config.program ||
      config.programPolicy?.knownStatus !== 'OBSERVED_FUNCTIONAL' || config.programPolicy.allowAutomaticRetry !== true ||
      config.rootUrl?.href !== root || config.cartUrl?.href !== root + 'cart' ||
      !/^[A-Z0-9-]+$/.test(config.sku || '') || config.pdpUrl?.href !== root + 'p/' + config.sku) {
    throw Error('BLOCKED: CO_EPP_SWITCH_PROGRAMME_PRODUCT_REQUIRED');
  }
}

const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

function requirePair(outgoing, incoming) {
  if (!normalize(outgoing) || !normalize(incoming) || normalize(outgoing) === normalize(incoming)) {
    throw Error('BLOCKED: CO_EPP_SWITCH_DISTINCT_ACCOUNTS_REQUIRED');
  }
}

function requireIdentity(user, expected) {
  if (!normalize(expected) || !isRegisteredUser(user, expected) ||
      (user.email && normalize(user.email) !== normalize(expected))) {
    throw Error('CO_EPP_SWITCH_WRONG_ACCOUNT');
  }
}

function requireEmpty(user, expected, cart, previous) {
  requireIdentity(user, expected);
  assertEmptyCart(cart);
  if (!normalize(cart.code) || cart.totalPrice?.currencyIso !== 'COP' || cart.totalPrice.value !== 0 ||
      previous && (normalize(user.uid) === normalize(previous.uid) || cart.code === previous.code)) {
    throw Error('CO_EPP_SWITCH_CLEAN_ACCOUNT_CART_REQUIRED');
  }
}

// Never permit a second add, deletion or quantity update to obtain the expected state.
function cartWrites(sku) {
  let active = null;
  return {
    arm(code) { active = code; },
    stop() { active = null; },
    allow(request) {
      const url = new URL(request.url());
      if (!login.blockMutation(request.method(), url.href)) return true;
      if (!active || request.method() !== 'POST' || url.username || url.password ||
          ![active, 'current'].some(code => url.origin + url.pathname.replace(/\/$/, '') === api + '/carts/' + code + '/entries')) return false;
      let body;
      try { body = request.postDataJSON(); } catch { return false; }
      if (body?.product?.code !== sku || body.quantity !== 1) return false;
      active = null;
      return true;
    },
  };
}

module.exports = { id, api, login, normalize, assertRun, requirePair, requireIdentity, requireEmpty, cartWrites };
