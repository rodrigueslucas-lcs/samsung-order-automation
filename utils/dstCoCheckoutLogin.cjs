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

async function signInAtCheckout(page, {
  env = process.env, credentials = require('./authHumanHandoff.cjs').credentialsForHandoff,
  complete = require('./authAccountLogin.cjs').completeAccountLogin, log = console.log,
} = {}) {
  const target = new URL(page.url());
  // A warm SSO return can already be on the storefront. The caller still
  // requires the checkout route and a fresh registered current-user response.
  if (target.origin === origin && target.pathname.startsWith('/co/')) return {operatorAssisted:false};
  if (target.origin !== 'https://account.samsung.com' || !target.pathname.startsWith('/iam/'))
    throw Error('CO_CHECKOUT_ACCOUNT_ORIGIN_REQUIRED');
  const identity = env.CO_AUTH_MANUAL === '1' || (env.CO_AUTH_SLOT && env.CO_AUTH_SLOT !== 'primary')
    ? null : credentials({market:'co',slot:'primary'}, {env});
  if (!identity) {
    log('[CO checkout] Complete Samsung Account sign-in manually in this window.');
    return {operatorAssisted:true};
  }
  let operatorAssisted = false;
  try {
    await complete(page, {
      market:'co', hostname:'stg2.shop.samsung.com', credentials:identity, timeout:180000,
      log:message => {
        if (message.includes('CAPTCHA/MFA')) {
          operatorAssisted = true;
          log('[CO checkout] CAPTCHA/MFA requires human completion.');
        }
      },
    });
    return {operatorAssisted};
  } catch (error) {
    // Playwright fill errors may contain argument values. Keep credentials
    // out of reports and never resubmit after a challenge or denial.
    if (error.code === 'AUTH_SECURITY_BLOCKED') throw Error('SAMSUNG_ACCOUNT_SECURITY_BLOCKED');
    throw Error(error.exitCode === 79 ? 'CO_CHECKOUT_ACCOUNT_REVIEW_REQUIRED' : 'CO_CHECKOUT_SIGN_IN_FAILED');
  }
}

module.exports = { origin, assertInteractiveRun, checkout, accountEndpoint, isRegistered, signInAtCheckout };
