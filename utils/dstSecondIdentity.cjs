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

async function readSecond(slug) {
  if (!['mx', 'co'].includes(slug)) throw Error('SECOND_MARKET_REQUIRED');
  const release = acquireMarketLease(slug, 'S2', { purpose: 'DST QR account identity check' });
  let context;
  try {
    const prefix = path.resolve(__dirname, '../playwright/.auth', slug + '-s2-second-');
    const state = prefix + 'user.json';
    const marker = JSON.parse(fs.readFileSync(prefix + 'verified.json', 'utf8'));
    if (marker.environment !== 'S2' || marker.hostname !== 'stg2.shop.samsung.com' ||
        (slug === 'mx' && marker.slot !== 'second') ||
        marker.authStateMtimeMs !== fs.statSync(state).mtimeMs ||
        marker.sessionStorageMtimeMs !== fs.statSync(prefix + 'session-storage.json').mtimeMs) {
      throw Error('STALE_MARKER');
    }
    context = await require('@playwright/test').request.newContext({
      storageState: state, extraHTTPHeaders: { origin: 'https://stg2.shop.samsung.com',
        referer: 'https://stg2.shop.samsung.com/' + slug + '/' },
    });
    const suffix = slug === 'mx' ? 'es_MX&curr=MXN' : 'es_CO&curr=COP';
    const url = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' +
      slug + '/users/current?fields=FULL&lang=' + suffix;
    const response = await context.get(url, { maxRetries: 0, maxRedirects: 0, timeout: 20000 });
    if (response.status() !== 200 || response.url() !== url) throw Error('SERVER_PROOF_REQUIRED');
    return emailOf(await response.json());
  } catch {
    throw Error('BLOCKED: ' + slug.toUpperCase() + '_S2_SECOND_IDENTITY_UNPROVEN');
  } finally {
    try { await context?.dispose(); } finally { release(); }
  }
}

async function fromQr(market, env = process.env, read = readSecond) {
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
module.exports = { fromQr, emailOf };
