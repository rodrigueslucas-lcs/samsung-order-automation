const { currencies, verifyAddonLines } = require('./cartAddons.cjs');
const { matchesCartUnits } = require('./dstEppCartCount.cjs');
const { isRegisteredUser } = require('./eppServerProof.cjs');
const programmes = {
  CO: ['SAM-24939', 'co_epp_agre'],
  MX: ['SAM-25031', 'pymesmx'],
  CL: ['SAM-24849', 'alianzas'],
  PE: ['SAM-25122', 'pe_membership_vip'],
};

// PE and CL do not have a persistent SECOND slot. Use only the expected
// email of the shared SECOND explicitly selected for the temporary browser.
// Never transfer a session or substitute credentials from the primary.
function outgoingIdentity(config, session) {
  const get = market => session.getPrimaryEppCredentials({ market, authSlot: 'second', environment: 'S2' });
  if (['MX', 'CO'].includes(config.market)) return get(config.market);
  if (!['CL', 'PE'].includes(config.market)) throw Error('EPP_SWITCH_UNSUPPORTED_MARKET');
  const mx = get('MX'), co = get('CO');
  if (!normalize(mx.email) || normalize(mx.email) !== normalize(co.email)) {
    throw Error('BLOCKED: EPP_SWITCH_SHARED_SECOND_NOT_PROVEN');
  }
  return { email: mx.email, password: null };
}

const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

function forMarket(market) {
  if (!Object.hasOwn(programmes, market)) throw Error('EPP_SWITCH_UNSUPPORTED_MARKET');
  const [id, programme] = programmes[market];
  const login = require('../flows/smb/dstEppLogin.cjs').cartLogin(market);
  const root = 'https://stg2.shop.samsung.com/' + market.toLowerCase() + '/multistore/' + programme + '/' + programme + '/';
  const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' + programme + '/users/current';
  const accepted = market === 'MX' ? ['OBSERVED_FUNCTIONAL', 'UNPROVEN'] : ['OBSERVED_FUNCTIONAL'];

  function assertRun(config, info, env = process.env) {
    if (!info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
        env.DST_DIRECT_LOGIN_ID !== id || env.TEST_MARKET !== market || env.TEST_STORE !== 'EPP' ||
        env.TEST_SUITE !== 'DST' || env.DST_PRIORITY !== 'P2' || env.DST_ENVIRONMENT !== 'S2' ||
        env.ENVIRONMENT !== 'S2' || env.BROWSER_MODE !== 'headed' || env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' ||
        !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== market.toLowerCase() || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
        !env.EPP_LEASE_TOKEN || env.EPP_LEASE_TOKEN === env.AUTH_MARKET_LEASE ||
        env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG || env.PWDEBUG ||
        env.PW_TRACE === '1' || env.PW_VIDEO === '1' ||
        ['PROFILE_WRITE', 'ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'REWARDS_REDEEM', 'CRONJOB_RUN']
          .some(key => env['ALLOW_' + key] === '1')) throw Error('BLOCKED: ' + market + '_EPP_SWITCH_DIRECT_HEADED_S2_REQUIRED');
    if (config.market !== market || config.environment !== 'S2' || config.authSlot !== 'primary' ||
        config.program !== programme || config.apiSite && config.apiSite !== config.program ||
        !accepted.includes(config.programPolicy?.knownStatus) || config.programPolicy.allowAutomaticRetry !== true ||
        config.rootUrl?.href !== root || config.cartUrl?.href !== root + 'cart' ||
        !/^[A-Z0-9-]+$/.test(config.sku || '') || config.pdpUrl?.href !== root + 'p/' + config.sku) {
      throw Error('BLOCKED: ' + market + '_EPP_SWITCH_PROGRAMME_PRODUCT_REQUIRED');
    }
  }

  function requirePair(outgoing, incoming) {
    if (![outgoing, incoming].every(email => /^[^@\s*]+@[^@\s*]+\.[^@\s*]+$/.test(normalize(email))) ||
        normalize(outgoing) === normalize(incoming)) {
      throw Error('BLOCKED: ' + market + '_EPP_SWITCH_DISTINCT_ACCOUNTS_REQUIRED');
    }
  }

  function requireIdentity(user, expected) {
    if (!normalize(expected) || !isRegisteredUser(user, expected) ||
        (user.email && normalize(user.email) !== normalize(expected))) {
      throw Error(market + '_EPP_SWITCH_WRONG_ACCOUNT');
    }
  }

  function requireEmpty(user, expected, cart, previous) {
    requireIdentity(user, expected);
    if (!matchesCartUnits(cart, 0) ||
        [cart.appliedVouchers, cart.externalServiceEntries].some(items =>
          items != null && (!Array.isArray(items) || items.length))) {
      throw Error('BLOCKED: ' + market + '_EPP_SWITCH_EMPTY_CART_REQUIRED');
    }
    if (!normalize(cart.code) || cart.totalPrice?.currencyIso !== currencies[market] || cart.totalPrice.value !== 0 ||
        previous && (normalize(user.uid) === normalize(previous.uid) || cart.code === previous.code)) {
      throw Error(market + '_EPP_SWITCH_CLEAN_ACCOUNT_CART_REQUIRED');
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

  function assertSource(cart, sku, empty) {
    if (!empty?.code || cart?.code !== empty.code || !matchesCartUnits(cart, 1)) {
      throw Error(market + '_EPP_CART_SOURCE_NOT_PROVEN');
    }
    verifyAddonLines(cart, sku, null, market);
  }
  return { market, id, api, login, normalize, assertRun, requirePair, requireIdentity, requireEmpty, cartWrites, assertSource };
}
module.exports = { forMarket, outgoingIdentity };
