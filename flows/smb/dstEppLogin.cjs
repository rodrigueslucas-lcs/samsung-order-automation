const { EventEmitter } = require('node:events');
const { watchEppServerProof } = require('../../utils/eppServerProof.cjs');
const { isFinancialSubmission } = require('../../utils/dstPilot.cjs');

const programmes = {
  CO: ['SAM-24926', 'co_epp_agre', ['OBSERVED_FUNCTIONAL']],
  MX: ['SAM-25017', 'pymesmx', ['UNPROVEN', 'OBSERVED_FUNCTIONAL']],
};

const qstProgrammes = {
  CL: ['SAM-24836', 'alianzas'],
  PE: ['SAM-25109', 'pe_membership_vip'],
};

function forQst(market) {
  if (!Object.hasOwn(qstProgrammes, market)) throw Error('QST_EPP_LOGIN_MARKET_REQUIRED');
  const [id, programme] = qstProgrammes[market];
  return programmeProof(market, programme, id, ['OBSERVED_FUNCTIONAL'], 'QST');
}

// Account switching reuses the proof, never the single-account login policy.
function cartLogin(market) {
  if (!Object.hasOwn(qstProgrammes, market)) return forMarket(market);
  const { isHome, isProgramme, watchLogin, blockMutation } = forQst(market);
  return { isHome, isProgramme, watchLogin, blockMutation };
}

function forMarket(market) {
  if (!Object.hasOwn(programmes, market)) throw Error('DST_EPP_LOGIN_MARKET_REQUIRED');
  const [id, programme, statuses] = programmes[market];
  return programmeProof(market, programme, id, statuses);
}

function programmeProof(market, programme, id, statuses, suite = 'DST') {
  const root = new URL('https://stg2.shop.samsung.com/' + market.toLowerCase() + '/multistore/' + programme + '/' + programme + '/');
  const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com';
  const current = '/tokocommercewebservices/v2/' + programme + '/users/current';

  function assertLoginRun(cfg, info, env = process.env) {
    const selected = suite === 'QST'
      ? env.QST_DIRECT_EPP_LOGIN_ID === id && env[market + '_EPP_QST_LOGIN'] === 'interactive' &&
        env[market + '_QST_TARGET_IDS'] === id && env[market + '_QST_ENVIRONMENT'] === 'S2' &&
        env.PLAYWRIGHT_NO_COPY_PROMPT === '1' && env.PW_TRACE === '0' && env.PW_VIDEO === '0' &&
        !env.DEBUG && !env.EPP_SESSION_BUNDLE_FILE && env.EPP_AUTH_PREFLIGHT !== '1' &&
        !env.EPP_CI_AUTHORITY_ROOT && !env.EPP_CI_PRIVATE_EVIDENCE && env.ENABLE_ALLURE === '0'
      : env.DST_PRIORITY === 'P2' && env.DST_ENVIRONMENT === 'S2' && env.DST_DIRECT_LOGIN_ID === id;
    if (cfg.market !== market || cfg.environment !== 'S2' || cfg.program !== programme ||
        cfg.rootUrl.href !== root.href || cfg.authSlot !== 'primary' || (cfg.apiSite && cfg.apiSite !== cfg.program) ||
        cfg.programPolicy?.allowAutomaticRetry !== true || !statuses.includes(cfg.programPolicy.knownStatus) ||
        env.TEST_MARKET !== market || env.TEST_STORE !== 'EPP' || env.TEST_SUITE !== suite ||
        !selected || env.ENVIRONMENT !== 'S2' || !info.title.startsWith(id + ' ') ||
        !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== market.toLowerCase() || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
        !env.EPP_LEASE_TOKEN || env.EPP_LEASE_TOKEN === env.AUTH_MARKET_LEASE ||
        env.BROWSER_MODE !== 'headed' || env.CI || env.JENKINS_URL || env.JENKINS_HOME || env.BUILD_TAG ||
        env.PWDEBUG || env.PW_TRACE === '1' || env.PW_VIDEO === '1' || info.retry || info.repeatEachIndex ||
        ['PROFILE_WRITE', 'ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'REWARDS_REDEEM', 'CRONJOB_RUN']
          .some(key => suite === 'QST' ? env['ALLOW_' + key] !== '0' : env['ALLOW_' + key] === '1')) {
      throw Error('BLOCKED: ' + market + '_EPP_LOGIN_REQUIRES_DIRECT_HEADED_S2');
    }
  }

  function isProgramme(value) {
    const url = new URL(value);
    return url.origin === root.origin && !url.username && !url.password &&
      [root.pathname, root.pathname + 'auth/multistore', root.pathname + 'auth/multistore/'].includes(url.pathname);
  }

  function isHome(value) {
    return new URL(value).href === root.href;
  }

  function assertAccess(state) {
    // A programme gate is not a second Samsung Account challenge. Never
    // supply a partner code, register or initiate corporate activation.
    if (['PE_VIP_MEMBERSHIP_REQUIRED', 'VERIFICATION_CODE_GATE', 'VERIFICATION_CODE_REJECTED',
      'CORPORATE_ACTIVATION_REQUIRED', 'ACCESS_GATE_VISIBLE'].includes(state.reason)) {
      throw Error('BLOCKED: ' + state.reason);
    }
  }

  function blockMutation(method, value) {
    const url = new URL(value);
    if (url.origin === 'https://account.samsung.com' || ['GET', 'HEAD', 'OPTIONS'].includes(method)) return false;
    if (isFinancialSubmission(method, value)) return true;
    if (!url.pathname.startsWith('/tokocommercewebservices/')) return false;
    // Permit the native login callback only. No cart, address, registration or
    // corporate activation may be created to obtain programme access.
    return ![api, root.origin].includes(url.origin) ||
      ![current.replace('/users/current', '/login/return'), current.replace('/users/current', '/login/return/')].includes(url.pathname);
  }

  // Give the shared server verifier only responses requested by the returned
  // programme Home. Pre-login reads and responses from other frames never count.
  function watchLogin(page, cfg, expectedEmail) {
    if (typeof expectedEmail !== 'string' || !expectedEmail.trim()) throw Error('BLOCKED: ' + market + '_EPP_PRIMARY_ACCOUNT_REQUIRED');
    let formSeen = false;
    let proof;
    let rejected = false;
    const requests = new Map();
    const events = new EventEmitter();
    // Record only aggregate browser signals on the programme page. A CORS
    // message can contain the full request URL, including private parameters.
    let apiCorsErrors = 0;
    let apiReadFailures = 0;
    const consoleMessage = message => {
      if (message.type() !== 'error' || !isProgramme(page.url())) return;
      const text = message.text();
      if (text.includes(api + '/') && /blocked by CORS policy/i.test(text)) apiCorsErrors++;
    };
    const failedRead = request => {
      if (request.method() === 'GET' && isProgramme(page.url()) &&
          new URL(request.url()).origin === api && ['fetch', 'xhr'].includes(request.resourceType())) {
        apiReadFailures++;
      }
    };
    const navigated = frame => {
      if (frame !== page.mainFrame()) return;
      const url = new URL(frame.url());
      if (url.origin === 'https://account.samsung.com' && /^\/iam\/(?:blocked|error)(?:\/|$)/i.test(url.pathname)) {
        rejected = true;
      }
      proof?.stop();
      proof = null;
      requests.clear();
      if (formSeen && !rejected && isHome(url)) proof = watchEppServerProof(events, cfg, { expectedEmail });
    };
    const requested = request => {
      if (!proof || request.method() !== 'GET') return;
      const url = new URL(request.url());
      if (![root.origin, api].includes(url.origin) || ![current, current + '/checkAccess'].includes(url.pathname) ||
          request.frame() !== page.mainFrame()) return;
      requests.set(url.pathname, request);
    };
    const responded = response => {
      const request = response.request();
      const path = new URL(request.url()).pathname;
      if (requests.get(path) !== request) return;
      requests.delete(path);
      events.emit('response', response);
    };
    page.on('framenavigated', navigated);
    page.on('console', consoleMessage);
    page.on('requestfailed', failedRead);
    page.on('request', requested);
    page.on('response', responded);
    return {
      assertAllowed() {
        if (rejected) throw Error('BLOCKED: ' + market + '_EPP_ACCOUNT_REJECTED_NO_RETRY');
      },
      sawAccountForm() {
        const url = new URL(page.url());
        if (formSeen || rejected || url.origin !== 'https://account.samsung.com' || !url.pathname.startsWith('/iam/')) {
          throw Error(market + '_EPP_ACCOUNT_FORM_REQUIRED');
        }
        formSeen = true;
      },
      diagnostic() {
        const url = new URL(page.url());
        const destination = isHome(url) ? 'HOME' : url.origin === 'https://account.samsung.com' ? 'ACCOUNT' :
          url.origin === root.origin && url.pathname.startsWith(root.pathname) ? 'PROGRAMME_OTHER' : 'OTHER';
        const state = proof?.snapshot();
        return { destination, formSeen, rejected, pending: requests.size,
          ...(apiCorsErrors || apiReadFailures ? { apiCorsErrors, apiReadFailures } : {}),
          registered: state?.userAccepted === true, entitlement: state?.accessAccepted === true,
          reason: state?.reason || 'NO_RETURNED_HOME_PROOF' };
      },
      async accepted() {
        const observed = proof;
        if (!observed || rejected) return false;
        await observed.settle();
        return proof === observed && !requests.size && observed.accepted() && isHome(page.url());
      },
      stop() {
        page.off('framenavigated', navigated);
        page.off('console', consoleMessage);
        page.off('requestfailed', failedRead);
        page.off('request', requested);
        page.off('response', responded);
        proof?.stop();
      },
    };
  }

  return { id, assertLoginRun, assertAccess, isHome, isProgramme, blockMutation, watchLogin };
}

module.exports = { forMarket, forQst, cartLogin };
