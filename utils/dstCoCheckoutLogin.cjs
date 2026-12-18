const origin = 'https://stg2.shop.samsung.com';
const api = new Set(['https://s2-api-cdn.ecom-stg.samsung.com', 'https://s2-smb-api-cdn.ecom-stg.samsung.com']);

function assertInteractiveRun(cfg, env) {
  if (cfg.environment !== 'S2' || cfg.market !== 'CO' || cfg.baseUrl.href !== origin + '/co/' ||
      cfg.setupUrl.href !== origin + '/getcookie.html' || cfg.pdpUrl.href !== origin + '/co/p/' + cfg.sku ||
      env.TEST_MARKET !== 'CO' || env.TEST_SUITE !== 'DST' || env.TEST_STORE !== 'BASE_STORE' ||
      env.ALLOW_PAYMENT_SUBMIT === '1' || env.ALLOW_ORDER_SUBMIT === '1') {
    throw Error('CO_DST_LOGIN_S2_ONLY');
  }
  if (env.BROWSER_MODE !== 'headed') throw Error('BLOCKED: CO_CHECKOUT_INTERACTIVE_LOGIN_REQUIRES_HEADED');
}

function checkout(url) {
  return url.origin === origin && url.pathname === '/co/checkout/one' &&
    url.searchParams.getAll('step').length === 1 &&
    /^CHECKOUT_STEP_(?:CONTACT_INFO|DELIVERY|PAYMENT)$/.test(url.searchParams.get('step'));
}

function accountEndpoint(url) {
  return api.has(url.origin) && url.pathname === '/tokocommercewebservices/v2/co/users/current';
}

function isRegistered(user) {
  return typeof user?.uid === 'string' && !!user.uid.trim() && !/^(?:anonymous|guest)$/i.test(user.uid.trim()) &&
    user.anonymous !== true && user.guest !== true && !/^guest$/i.test(user.type);
}

const { signInAtCheckout: signIn } = require('./dstCheckoutSignIn.cjs');
const signInAtCheckout = (page, options) => signIn('co', page, options);

module.exports = { origin, assertInteractiveRun, checkout, accountEndpoint, isRegistered, signInAtCheckout };
