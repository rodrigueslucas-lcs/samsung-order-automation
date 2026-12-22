const fs = require('node:fs');
const path = require('node:path');
const { acquireMarketLease } = require('./authMarketLease.cjs');
const { isRegisteredUser } = require('./eppServerProof.cjs');

// QR sign-in does not create a password file. Resolve only an expected email
// through the original Base Store. Do not install that state in the test.
function emailOf(user) {
  const email = String(user?.email || user?.uid || '').trim().toLowerCase();
  if (!/^[^@\s*]+@[^@\s*]+\.[^@\s*]+$/.test(email) || !isRegisteredUser(user, email) ||
      (user.uid.includes('@') && user.uid.trim().toLowerCase() !== email)) {
    throw Error('BLOCKED: SECOND_IDENTITY_UNPROVEN');
  }
  return email;
}

async function readAccount(slug, slot = 'second', includeCart = false) {
  if (!['mx', 'co'].includes(slug)) throw Error('SECOND_MARKET_REQUIRED');
  const release = acquireMarketLease(slug, 'S2', { purpose: 'DST QR account identity check' });
  let context;
  try {
    if (includeCart && release.env.AUTH_MARKET_LEASE !== process.env.AUTH_MARKET_LEASE) throw Error('LEASE_REQUIRED');
    const prefix = path.resolve(__dirname, '../playwright/.auth', slug + '-s2-' + (slot === 'second' ? 'second-' : ''));
    const state = prefix + 'user.json';
    const marker = JSON.parse(fs.readFileSync(prefix + 'verified.json', 'utf8'));
    if (marker.environment !== 'S2' || marker.hostname !== 'stg2.shop.samsung.com' ||
        (slug === 'mx' && marker.slot !== slot) ||
        marker.authStateMtimeMs !== fs.statSync(state).mtimeMs ||
        marker.sessionStorageMtimeMs !== fs.statSync(prefix + 'session-storage.json').mtimeMs) {
      throw Error('STALE_MARKER');
    }
    context = await require('@playwright/test').request.newContext({
      storageState: state, extraHTTPHeaders: { origin: 'https://stg2.shop.samsung.com',
        referer: 'https://stg2.shop.samsung.com/' + slug + '/' },
    });
    const suffix = slug === 'mx' ? 'es_MX&curr=MXN' : 'es_CO&curr=COP';
    async function read(pathname) {
      const url = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' +
        slug + '/users/current' + pathname + '?fields=FULL&lang=' + suffix;
      const response = await context.get(url, { maxRetries: 0, maxRedirects: 0, timeout: 20000 });
      if (response.status() !== 200 || response.url() !== url) throw Error('SERVER_PROOF_REQUIRED');
      return response.json();
    }
    const user = await read('');
    const email = emailOf(user);
    if (!includeCart) return email;
    return { user, cart: await read('/carts/current') };
  } catch {
    if (includeCart) throw Error('BLOCKED: MX_CART_SWITCH_REGISTERED_PREFLIGHT_REQUIRED');
    throw Error('BLOCKED: ' + slug.toUpperCase() + '_S2_SECOND_IDENTITY_UNPROVEN');
  } finally {
    try { await context?.dispose(); } finally { release(); }
  }
}

// Check both saved MX identities and carts before the first Add. These states
// are never installed into the browser where the operator will sign out.
async function mxLogoutAccounts(config, info, primary, env = process.env, read = readAccount) {
  const policy = require('./dstCartLogout.cjs').cartLogoutContract('MX', 'QST');
  policy.assertRun(config, info, env);
  const outgoing = await read('mx', 'second', true);
  const incoming = await read('mx', 'primary', true);
  const email = emailOf(outgoing.user);
  policy.requirePair(email, primary.email);
  policy.requireEmpty(outgoing, email);
  policy.requireEmpty(incoming, primary.email, { uid: outgoing.user.uid, code: outgoing.cart.code });
  return { outgoing: { email }, incoming: primary };
}

async function fromQr(market, env = process.env, read = readAccount) {
  const base = { CL: 'SAM-24805', PE: 'SAM-25077' };
  const epp = { MX: 'SAM-25031', CO: 'SAM-24939', CL: 'SAM-24849', PE: 'SAM-25122' };
  const id = (env.TEST_STORE === 'EPP' ? epp : env.TEST_STORE === 'BASE_STORE' ? base : {})[market];
  if (!id || env.TEST_MARKET !== market || env.TEST_SUITE !== 'DST' || env.DST_DIRECT_LOGIN_ID !== id ||
      env.ENVIRONMENT !== 'S2' || env.DST_ENVIRONMENT !== 'S2' || env.BROWSER_MODE !== 'headed' ||
      !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== market.toLowerCase() ||
      env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' || env.CI || env.JENKINS_URL || env.BUILD_TAG || env.JENKINS_HOME) {
    throw Error('SECOND_REQUIRES_LOCAL_S2_CART_LOGOUT');
  }
  if (market === 'MX' || market === 'CO') return read(market.toLowerCase());
  const mx = await read('mx');
  const co = await read('co');
  if (!mx || mx !== co) throw Error('BLOCKED: SHARED_SECOND_NOT_PROVEN');
  return mx;
}
// PE and CL use the same SECOND as MX/CO. QR sessions prove an email,
// never a password. Only use a complete, explicit SECOND credential pair.
async function sharedSecond(market, configured, env = process.env, resolve = fromQr) {
  if (!['CL', 'PE'].includes(market)) throw Error('SECOND_MARKET_REQUIRED');
  const email = await resolve(market, env);
  const pairs = [configured, ...['MX', 'CO'].map(prefix => ({
    email: env[prefix + '_SECOND_SAMSUNG_EMAIL'],
    password: env[prefix + '_SECOND_SAMSUNG_PASSWORD'],
  }))].filter(pair => pair?.email);
  if (pairs.some(pair => pair.email.trim().toLowerCase() !== email)) {
    throw Error('BLOCKED: SHARED_SECOND_NOT_PROVEN');
  }
  const passwords = new Set(pairs.map(pair => pair.password).filter(Boolean));
  if (passwords.size > 1) throw Error('BLOCKED: CONFLICTING_SECOND_CREDENTIALS');
  return { email, password: [...passwords][0] };
}
module.exports = { fromQr, emailOf, mxLogoutAccounts, sharedSecond };
