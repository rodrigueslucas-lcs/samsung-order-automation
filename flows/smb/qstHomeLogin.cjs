const { origin, isRegistered } = require('../../utils/dstCoCheckoutLogin.cjs');

const cases = { CO: 'SAM-24873', PE: 'SAM-25055' };
const api = new Set(['https://s2-api-cdn.ecom-stg.samsung.com', 'https://s2-smb-api-cdn.ecom-stg.samsung.com']);

function forMarket(market) {
  if (!Object.hasOwn(cases, market)) throw Error('Unsupported Home login market');
  const id = cases[market];
  const code = market.toLowerCase();
  function accountEndpoint(url) {
    return api.has(url.origin) && url.pathname === '/tokocommercewebservices/v2/' + code + '/users/current';
  }

  // The normal campaign uses this test as a saved-session preflight. Only a
  // direct local invocation may start a new interactive Samsung Account login.
  function interactiveHomeLogin(cfg, info, env = process.env) {
    if (!env[market + '_QST_HOME_LOGIN']) return false;
    if (env[market + '_QST_HOME_LOGIN'] !== 'interactive' ||
        cfg.market !== market || cfg.environment !== 'S2' || cfg.baseUrl.href !== origin + '/' + code + '/' ||
        cfg.setupUrl?.href !== origin + '/getcookie.html' ||
        env.TEST_MARKET !== market || env.TEST_SUITE !== 'P1/QST' || env.TEST_STORE !== 'BASE_STORE' ||
        env[market + '_QST_TARGET_IDS'] !== id || !info.title.startsWith(id + ' ') ||
        env.BROWSER_MODE !== 'headed' || env.CI || env.JENKINS_URL || env.BUILD_TAG || env.JENKINS_HOME ||
        info.retry || info.repeatEachIndex || env.PWDEBUG || env.PW_TRACE === '1' || env.PW_VIDEO === '1' ||
        !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== code || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
        ['ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'PROFILE_WRITE', 'REWARDS_REDEEM', 'CRONJOB_RUN']
          .some(flag => env['ALLOW_' + flag] === '1')) {
      throw Error('BLOCKED: ' + market + '_HOME_LOGIN_REQUIRES_LOCAL_HEADED_SINGLE_S2');
    }
    return true;
  }

  function isHome(url) {
    return url.origin === origin && !url.username && !url.password && ['/' + code, '/' + code + '/'].includes(url.pathname) &&
      !url.search && !url.hash;
  }

  function isAccount(url) {
    return url.origin === 'https://account.samsung.com' && !url.username && !url.password &&
      /^\/iam\/(?!error(?:\/|$)|blocked(?:\/|$))/i.test(url.pathname);
  }

  // Only a request initiated in the returned Home document counts. A late
  // response from the anonymous page, popup or an earlier document cannot pass.
  function watchHomeLogin(page, expectedEmail) {
    let accountReached = false;
    let returned = false;
    let current = null;
    let registered = false;
    const navigated = frame => {
      if (frame !== page.mainFrame()) return;
      const url = new URL(frame.url());
      if (isAccount(url)) accountReached = true;
      returned = accountReached && isHome(url);
      current = null;
      registered = false;
    };
    const requested = request => {
      if (!returned || request.method() !== 'GET' || !accountEndpoint(new URL(request.url())) ||
          request.frame() !== page.mainFrame()) return;
      current = request;
      registered = false;
    };
    const responded = async response => {
      const request = response.request();
      if (request !== current || response.status() !== 200) return;
      const user = await response.json().catch(() => null);
      if (request === current) registered = isRegistered(user) && (!expectedEmail ||
        [user.uid, user.email].some(value => typeof value === 'string' && value.trim().toLowerCase() === expectedEmail.trim().toLowerCase()));
    };
    page.on('framenavigated', navigated);
    page.on('request', requested);
    page.on('response', responded);
    return {
      accountReached: () => accountReached,
      authenticatedHome: () => returned && registered && isHome(new URL(page.url())),
      stop() {
        page.off('framenavigated', navigated);
        page.off('request', requested);
        page.off('response', responded);
      },
    };
  }

  return { interactiveHomeLogin, isHome, isAccount, watchHomeLogin };
}

module.exports = { forMarket };
