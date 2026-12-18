async function signInAtCheckout(market, page, {
  env = process.env, credentials = require('./authHumanHandoff.cjs').credentialsForHandoff,
  complete = require('./authAccountLogin.cjs').completeAccountLogin, log = console.log,
} = {}) {
  if (!['co', 'mx'].includes(market)) throw Error('CHECKOUT_LOGIN_UNREVIEWED_MARKET');
  const prefix = market.toUpperCase();
  const target = new URL(page.url());
  // A warm SSO return can already be on the storefront. The caller still
  // requires the checkout route and a fresh registered current-user response.
  if (target.origin === 'https://stg2.shop.samsung.com' && target.pathname.startsWith('/' + market + '/')) return {operatorAssisted:false};
  if (target.origin !== 'https://account.samsung.com' || !target.pathname.startsWith('/iam/'))
    throw Error(prefix + '_CHECKOUT_ACCOUNT_ORIGIN_REQUIRED');
  const identity = env[prefix + '_AUTH_MANUAL'] === '1' || (env[prefix + '_AUTH_SLOT'] && env[prefix + '_AUTH_SLOT'] !== 'primary')
    ? null : credentials({market,slot:'primary'}, {env});
  if (!identity) {
    log('[' + prefix + ' checkout] Complete Samsung Account sign-in manually in this window.');
    return {operatorAssisted:true};
  }
  let operatorAssisted = false;
  try {
    await complete(page, {
      market, hostname:'stg2.shop.samsung.com', credentials:identity, timeout:180000,
      log:message => {
        if (message.includes('CAPTCHA/MFA')) {
          operatorAssisted = true;
          log('[' + prefix + ' checkout] CAPTCHA/MFA requires human completion.');
        }
      },
    });
    return {operatorAssisted};
  } catch (error) {
    // Playwright fill errors may contain argument values. Keep credentials
    // out of reports and never resubmit after a challenge or denial.
    if (error.code === 'AUTH_SECURITY_BLOCKED') throw Error('SAMSUNG_ACCOUNT_SECURITY_BLOCKED');
    throw Error(error.exitCode === 79 ? prefix + '_CHECKOUT_ACCOUNT_REVIEW_REQUIRED' : prefix + '_CHECKOUT_SIGN_IN_FAILED');
  }
}

module.exports = { signInAtCheckout };
