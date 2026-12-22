const { origin, isRegistered } = require('../../utils/dstCoCheckoutLogin.cjs');

const cases = { CL: 'SAM-24784', CO: 'SAM-24873', PE: 'SAM-25055', MX: 'SAM-24962' };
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
    if (market === 'MX' && (cfg.country !== 'MX' || cfg.bootstrapUrl?.href !== origin + '/getcookie.html' ||
        env.MX_QST_ENVIRONMENT !== 'S2' || env.ENVIRONMENT !== 'S2' || env.DEBUG ||
        env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' || (env.MX_AUTH_SLOT || 'primary') !== 'primary')) {
      throw Error('BLOCKED: MX_HOME_LOGIN_REQUIRES_PRIMARY_S2');
    }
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
    let documentLoading = false;
    let homeUrl;
    let state = 'awaiting-account';
    const changes = [];
    function record(next) {
      state = next;
      if (changes.length < 50) changes.push(next);
    }
    const navigated = frame => {
      if (frame !== page.mainFrame()) return;
      const url = new URL(frame.url());
      // PE updates history while users/current is still in flight. A history
      // event on the same Home URL is not a new document. A real reload is.
      if ((market === 'PE' || market === 'CL' || market === 'MX') && returned && !documentLoading && homeUrl === url.href) {
        if (changes.length < 50) changes.push('same-document-home');
        return;
      }
      documentLoading = false;
      if (isAccount(url)) accountReached = true;
      returned = accountReached && isHome(url);
      homeUrl = returned ? url.href : undefined;
      current = null;
      registered = false;
      record(returned ? 'home-navigation' : isAccount(url) ? 'account-navigation' : 'other-navigation');
    };
    const requested = request => {
      if ((market === 'PE' || market === 'CL' || market === 'MX') && request.isNavigationRequest?.() && request.frame() === page.mainFrame()) {
        documentLoading = true;
        current = null;
        registered = false;
        record('document-loading');
        return;
      }
      if (documentLoading || !returned || request.method() !== 'GET' || !accountEndpoint(new URL(request.url())) ||
          request.frame() !== page.mainFrame()) return;
      current = request;
      registered = false;
      record('identity-pending');
    };
    const responded = async response => {
      const request = response.request();
      if (request !== current) return;
      if (response.status() !== 200) {
        record('identity-http-' + response.status());
        return;
      }
      const user = await response.json().catch(() => null);
      if (request !== current) return;
      registered = isRegistered(user) && (!expectedEmail ||
        [user.uid, user.email].some(value => typeof value === 'string' && value.trim().toLowerCase() === expectedEmail.trim().toLowerCase()));
      record(registered ? 'verified' : !user ? 'invalid-json' : isRegistered(user) ? 'different-user' : 'not-registered');
    };
    page.on('framenavigated', navigated);
    page.on('request', requested);
    page.on('response', responded);
    return {
      accountReached: () => accountReached,
      authenticatedHome: () => returned && registered && isHome(new URL(page.url())),
      diagnostics: () => ({ state, atHome: isHome(new URL(page.url())), changes: [...changes] }),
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
