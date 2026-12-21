const { origin, accountEndpoint, isRegistered } = require('../../utils/dstCoCheckoutLogin.cjs');

// The normal CO campaign uses this test as a saved-session preflight. Only a
// direct local invocation may start a new interactive Samsung Account login.
function interactiveHomeLogin(cfg, info, env = process.env) {
  if (!env.CO_QST_HOME_LOGIN) return false;
  if (env.CO_QST_HOME_LOGIN !== 'interactive' ||
      cfg.market !== 'CO' || cfg.environment !== 'S2' || cfg.baseUrl.href !== origin + '/co/' ||
      cfg.setupUrl?.href !== origin + '/getcookie.html' ||
      env.TEST_MARKET !== 'CO' || env.TEST_SUITE !== 'P1/QST' || env.TEST_STORE !== 'BASE_STORE' ||
      env.CO_QST_TARGET_IDS !== 'SAM-24873' || !info.title.startsWith('SAM-24873 ') ||
      env.BROWSER_MODE !== 'headed' || env.CI || env.JENKINS_URL || env.BUILD_TAG || env.JENKINS_HOME ||
      info.retry || info.repeatEachIndex || env.PWDEBUG || env.PW_TRACE === '1' || env.PW_VIDEO === '1' ||
      !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== 'co' || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
      ['ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'PROFILE_WRITE', 'REWARDS_REDEEM', 'CRONJOB_RUN']
        .some(flag => env['ALLOW_' + flag] === '1')) {
    throw Error('BLOCKED: CO_HOME_LOGIN_REQUIRES_LOCAL_HEADED_SINGLE_S2');
  }
  return true;
}

function isHome(url) {
  return url.origin === origin && !url.username && !url.password && /^\/co\/?$/.test(url.pathname) &&
    !url.search && !url.hash;
}

function isAccount(url) {
  return url.origin === 'https://account.samsung.com' && !url.username && !url.password &&
    /^\/iam\/(?!error(?:\/|$)|blocked(?:\/|$))/i.test(url.pathname);
}

// Only a request initiated in the returned Home document counts. A late
// response from the anonymous page, popup or an earlier document cannot pass.
function watchHomeLogin(page) {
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
    if (request === current) registered = isRegistered(user);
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

module.exports = { interactiveHomeLogin, isHome, isAccount, watchHomeLogin };
