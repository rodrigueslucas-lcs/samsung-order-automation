const { isFinancialSubmission } = require('./dstPilot.cjs');

function cartLogoutContract(market, suite = 'DST') {
  const mxQst = market === 'MX' && suite === 'QST';
  if (!mxQst && (suite !== 'DST' || !['CL', 'PE'].includes(market))) throw Error('Unsupported cart logout market');
  const id = mxQst ? 'SAM-24986' : market === 'PE' ? 'SAM-25077' : 'SAM-24805';
  const slug = market.toLowerCase();
  const currency = mxQst ? 'MXN' : market === 'PE' ? 'PEN' : 'CLP';
  function validAmount(value) {
    if (!Number.isFinite(value) || value <= 0) return false;
    if (market === 'CL') return Number.isSafeInteger(value);
    const cents = Math.round(value * 100);
    return Number.isSafeInteger(cents) && cents / 100 === value;
  }
  const root = 'https://stg2.shop.samsung.com/' + slug + '/';
  const account = 'https://account.samsung.com';
  const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' + slug + '/users/current';
  const normalize = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

  function assertRun(config, info, env = process.env) {
    const direct = mxQst
      ? env.TEST_SUITE === 'P1/QST' && env.MX_QST_CART_LOGOUT === 'interactive' &&
        env.MX_QST_DIRECT_LOGOUT_ID === id && env.MX_QST_TARGET_IDS === id &&
        env.MX_QST_ENVIRONMENT === 'S2' && env.MX_AUTH_AUTO_RENEW === '0' &&
        (env.MX_AUTH_SLOT || 'primary') === 'primary' && !env.MX_QST_HOME_LOGIN && !env.DEBUG &&
        !env.MX_QST_SECOND_AUTH_STATE && !env.MX_QST_SECOND_SESSION_STORAGE &&
        !env.DST_DIRECT_LOGIN_ID && !env.LOCAL_SAM_ORDER_RUN && env.PW_TRACE === '0' && env.PW_VIDEO === '0'
      : env.DST_DIRECT_LOGIN_ID === id && env.TEST_SUITE === 'DST' &&
        env.DST_PRIORITY === 'P2' && env.DST_ENVIRONMENT === 'S2';
    if (!info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
        !direct || env.TEST_MARKET !== market || env.TEST_STORE !== 'BASE_STORE' ||
        env.ENVIRONMENT !== 'S2' || env.BROWSER_MODE !== 'headed' || env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' ||
        !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== slug || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
        env.AUTH_KEEPALIVE === '1' || env[market + '_AUTH_AUTO_RENEW'] === '1' ||
        env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG || env.PWDEBUG ||
        env.PW_TRACE === '1' || env.PW_VIDEO === '1' || env.DST_DIRECT_ORDER_ID ||
        ['PROFILE_WRITE', 'ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'REWARDS_REDEEM', 'CRONJOB_RUN']
          .some(key => env['ALLOW_' + key] !== '0')) {
      throw Error('BLOCKED: ' + market + '_CART_SWITCH_DIRECT_HEADED_S2_REQUIRED');
    }
    if (config.market !== market || config.environment !== 'S2' ||
        (mxQst && (config.country !== 'MX' || config.bootstrapUrl?.href !== config.setupUrl?.href)) ||
        config.baseUrl?.href !== root || config.cartUrl?.href !== root + 'cart' ||
        config.setupUrl?.href !== 'https://stg2.shop.samsung.com/getcookie.html' ||
        !/^[A-Z0-9-]+$/.test(config.sku || '') || config.pdpUrl?.href !== root + 'p/' + config.sku) {
      throw Error('BLOCKED: ' + market + '_CART_SWITCH_STOREFRONT_REQUIRED');
    }
  }

  function requirePair(outgoing, incoming) {
    if (![outgoing, incoming].every(value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalize(value))) ||
        normalize(outgoing) === normalize(incoming)) throw Error('BLOCKED: ' + market + '_CART_SWITCH_DISTINCT_ACCOUNTS_REQUIRED');
  }

  function requireIdentity(user, expected) {
    const uid = normalize(user?.uid);
    if (!uid || /^(?:anonymous|guest)(?:$|[-_:])/.test(uid) || !normalize(expected) ||
        normalize(user.email || uid) !== normalize(expected) ||
        (uid.includes('@') && uid !== normalize(expected))) throw Error(market + '_CART_SWITCH_WRONG_ACCOUNT');
  }

  function requireEmptyValue(cart) {
    if (!/^[A-Za-z0-9_-]+$/.test(cart?.code || '') || !Array.isArray(cart.entries) || cart.entries.length ||
        cart.totalItems || cart.totalUnitCount || cart.externalServiceEntries?.length || cart.appliedVouchers?.length ||
        cart.hasTradeIn || (mxQst && cart.hasTradeUp) || cart.totalPrice?.currencyIso !== currency ||
        cart.totalPrice.value !== 0) {
      throw Error('BLOCKED: ' + market + '_CART_SWITCH_EMPTY_INDEPENDENT_CART_REQUIRED');
    }
  }

  function requireEmpty({ user, cart }, expected, previous) {
    requireIdentity(user, expected);
    requireEmptyValue(cart);
    if (previous && (previous.code === cart.code || normalize(previous.uid) === normalize(user.uid))) {
      throw Error('BLOCKED: ' + market + '_CART_SWITCH_EMPTY_INDEPENDENT_CART_REQUIRED');
    }
  }

  function requireSignedOut({ user, cart }, previous) {
    if (!mxQst || user?.uid !== 'anonymous' || !previous?.code || previous.code === cart?.code) {
      throw Error('MX_CART_SWITCH_SIGNED_OUT_CART_UNPROVEN');
    }
    requireEmptyValue(cart);
  }

  function requireAdded(before, after, expected, sku) {
    requireIdentity(after.user, expected);
    const { cart, user } = after;
    const line = cart?.entries?.[0];
    if (normalize(before.user.uid) !== normalize(user.uid) || cart?.code !== before.cart.code ||
        !Array.isArray(cart?.entries) || cart.entries.length !== 1 || line?.product?.code !== sku ||
        line.quantity !== 1 || line.isServiceEntry || line.giveAway || line.selectedAddedServices?.length ||
        cart.externalServiceEntries?.length || cart.appliedVouchers?.length ||
        ![line.totalPrice, cart.totalPrice].every(price => price?.currencyIso === currency &&
          validAmount(price.value))) throw Error(market + '_CART_SWITCH_PRODUCT_NOT_PROVEN');
    return { uid: user.uid, code: cart.code };
  }

  function contactMatches(user, expected, fields) {
    requireIdentity(user, expected);
    if (normalize(fields.email) !== normalize(expected) ||
        (mxQst && !['firstName', 'lastName'].every(key => normalize(user[key])))) return false;
    // Some customer DTOs supply only a single display name. Never infer a
    // first or last name by splitting it. Compare each known field directly.
    return ['firstName', 'lastName'].every(key => !normalize(user[key]) ||
      normalize(user[key]) === normalize(fields[key]));
  }

  // Keep optional storefront traffic blocked, without treating it as an
  // attempted change to the customer's cart or invalidating the whole page.
  function optionalBackground(request) {
    if (mxQst || request.method() !== 'POST' || request.isNavigationRequest() ||
        !['xhr', 'fetch', 'ping'].includes(request.resourceType())) return false;
    const url = new URL(request.url());
    if (url.username || url.password) return false;
    const target = url.origin + url.pathname;
    const store = api.slice(0, -'/users/current'.length);
    return target === 'https://www.samsung.com/chat/api/livechat/cart/update-cart' ||
      (target.startsWith(store + '/') &&
        /^\/(?:recommendation\/users\/current\/[^/]+|order\/[^/]+\/analytics)\/?$/.test(target.slice(store.length)));
  }

  // The temporary browser is shared by both sign-ins. Permit a single native
  // logout of the outgoing account, and one product POST per verified empty cart.
  function guard(sku) {
    let signingIn = false, loginCount = 0, signingOut = false, loggedOut = false, pendingCart, adds = 0;
    let emptyCartVerified = false;
    const deny = () => { throw Error(market + '_CART_SWITCH_INVALID_SEQUENCE'); };
    return {
      startLogin() {
        if (signingIn || signingOut || loginCount !== Number(loggedOut)) deny();
        signingIn = true;
      },
      finishLogin() {
        if (!signingIn) deny();
        signingIn = false;
        loginCount++;
      },
      verifiedEmptyCart() {
        if (mxQst || signingIn || signingOut || pendingCart || adds !== loginCount - 1) deny();
        emptyCartVerified = true;
      },
      armCart(code) {
        if (signingIn || signingOut || pendingCart || adds !== loginCount - 1 ||
            !/^[A-Za-z0-9_-]+$/.test(code || '')) deny();
        pendingCart = code;
      },
      verifyAdded() {
        if (pendingCart || !adds || adds !== loginCount) deny();
      },
      startLogout() {
        if (signingIn || signingOut || loggedOut || adds !== 1 || loginCount !== 1) deny();
        signingOut = true;
      },
      finishLogout() {
        if (!loggedOut || !signingOut) deny();
        signingOut = false;
      },
      allow(request) {
        const url = new URL(request.url()), method = request.method();
        const target = url.origin + url.pathname;
        if (url.username || url.password) return false;
        if (url.origin === account) {
          if (/\/(?:logout|sign-out)(?:\/|$)/i.test(url.pathname)) return signingOut;
          return signingIn || signingOut || (!request.isNavigationRequest() && ['GET', 'HEAD', 'OPTIONS'].includes(method));
        }
        if (/\/logout\/?$/i.test(url.pathname)) {
          if (!signingOut || loggedOut || target !== root + 'logout' || method !== 'GET') return false;
          loggedOut = true;
          return true;
        }
        if (request.isNavigationRequest() && request.frame() === request.frame().page().mainFrame() &&
            !target.startsWith(root) && target !== 'https://stg2.shop.samsung.com/getcookie.html' &&
            !(signingIn && target === api.replace('/users/current', '/login/return'))) return false;
        if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;
        if (isFinancialSubmission(method, url.href) || /backoffice|cronjobs?|\/(addresses|profile)(\/|$)/i.test(url.pathname)) return false;
        if (signingIn && method === 'POST' &&
            [api.replace('/users/current', '/login/return'), root + 'login/return'].includes(target.replace(/\/$/, ''))) return true;
        if (!url.pathname.startsWith('/tokocommercewebservices/')) {
          return !/\/(?:carts?|users|addToCart|checkout)(\/|$)/i.test(url.pathname);
        }
        // The S2 PDP initializes the empty cart with {} before the product
        // POST. No merge, restore, customer reference or entries are allowed.
        if (!mxQst && emptyCartVerified && method === 'POST' && target === api + '/carts' &&
            !request.isNavigationRequest() && request.postData() === '{}' &&
            [...url.searchParams.keys()].every(key => ['fields', 'lang', 'curr'].includes(key)) &&
            request.frame().url().split('?')[0] === root + 'p/' + sku) return true;
        if (!pendingCart || method !== 'POST' ||
            ![pendingCart, 'current'].some(code => target.replace(/\/$/, '') === api + '/carts/' + code + '/entries')) return false;
        let body;
        try { body = request.postDataJSON(); } catch { return false; }
        if (body?.product?.code !== sku || body.quantity !== 1) return false;
        emptyCartVerified = false;
        pendingCart = undefined;
        adds++;
        return true;
      },
    };
  }

  return { market, slug, id, suite, root, api, account, normalize, assertRun, requirePair, requireIdentity,
    requireEmpty, requireSignedOut, requireAdded, contactMatches, guard, optionalBackground };
}

module.exports = { cartLogoutContract };
