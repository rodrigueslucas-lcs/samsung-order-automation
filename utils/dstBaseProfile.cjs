const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const addresses = require('./dstAddressContracts.cjs');

const owners = { CO: 'SAM-24876', MX: 'SAM-24965' };

function profileScope(config, info, slot, env = process.env) {
  addresses.requireProfileWrite(env);
  const market = env.TEST_MARKET;
  const id = owners[market];
  const entry = { market, store: 'BASE_STORE', id };
  if (!id || !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      (config.market || config.country) !== market || slot !== 'primary' ||
      env.DST_ENVIRONMENT !== 'S2' || env.TEST_SUITE !== 'DST' || env.TEST_STORE !== entry.store ||
      config.environment !== 'S2' || config.baseUrl.href !== 'https://stg2.shop.samsung.com/' + market.toLowerCase() + '/' ||
      (config.setupUrl || config.bootstrapUrl)?.href !== 'https://stg2.shop.samsung.com/getcookie.html' ||
      env.ALLOW_ORDER_SUBMIT === '1' || env.ALLOW_PAYMENT_SUBMIT === '1') {
    throw Error('DST_BASE_PROFILE_QA_SCOPE_REQUIRED');
  }
  const account = addresses.addressScope(config, entry).api.slice(0, -1);
  return { entry, account, endpoint: account + '/addresses', route: config.baseUrl.href + 'mypage/profile-setting' };
}

// Match the existing FIRST login precedence. No login, credentials export or fallback to SECOND.
function expectedIdentity(market, env = process.env) {
  let email = env.SAMSUNG_ACCOUNT_EMAIL?.trim() || env[market + '_SAMSUNG_EMAIL']?.trim();
  if (!email) {
    const names = market === 'CO' ? ['samsung','mx','co'] : ['samsung','mx'];
    const file = names.map(name => path.resolve('playwright/.auth', name + '-storefront-user.json')).find(p => fs.existsSync(p));
    if (file) {
      try { email = JSON.parse(fs.readFileSync(file, 'utf8')).email?.trim(); }
      catch { throw Error('DST_BASE_PROFILE_IDENTITY_UNREADABLE'); }
    }
  }
  if (!email || !email.includes('@')) throw Error('BLOCKED: DST_BASE_PROFILE_QA_IDENTITY_REQUIRED');
  return email.toLowerCase();
}

function isOwner(user, email) {
  return typeof user?.uid === 'string' && !!user.uid.trim() &&
    !/^(anonymous|guest)$/i.test(user.uid.trim()) && !/^(anonymous|guest)$/i.test(user.type) &&
    !user.guest && !user.anonymous &&
    typeof user.email === 'string' && !!email && user.email.trim().toLowerCase() === email;
}

function matches(row, item) {
  return /^QA AUTOMATION [A-Z]{6}$/.test(item.street) &&
    addresses.normalized(row.line2) === addresses.normalized(item.street) &&
    addresses.normalized(row.line1) === item.number &&
    row.defaultAddress !== true && row.defaultShippingAddress !== true && row.defaultBillingAddress !== true &&
    row.billingAddress !== true && row.shippingAddress !== false;
}

function verifyState(baseline, payload, fixture, id) {
  const originals = addresses.addresses(baseline);
  const current = addresses.addresses(payload);
  if (!originals.every(row => current.some(item => item.id === row.id && isDeepStrictEqual(row, item)))) {
    throw Error('DST_BASE_PROFILE_PREEXISTING_RECORD_CHANGED');
  }
  const added = current.filter(row => !originals.some(original => original.id === row.id));
  if (!fixture) {
    if (added.length) throw Error('DST_BASE_PROFILE_NOT_RESTORED');
    return;
  }
  if (added.length !== 1 || !/^[A-Za-z0-9_-]+$/.test(added[0].id) ||
      (id && added[0].id !== id) || !matches(added[0], fixture)) throw Error('DST_BASE_PROFILE_NEW_ID_REQUIRED');
  return added[0].id;
}

function writePermit(endpoint, baseline) {
  const protectedIds = new Set(addresses.addresses(baseline).map(row => row.id));
  let next = 'create', request, editedId;
  return {
    arm(operation, id, item) {
      if (request || operation !== next || !next || protectedIds.has(id) ||
          (operation === 'create' ? id !== undefined : typeof id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(id)) ||
          (operation === 'delete' && id !== editedId)) throw Error('DST_BASE_PROFILE_WRITE_PLAN_INVALID');
      request = { target: id ? endpoint + '/' + id : endpoint, id, item };
    },
    allow(method, url, payload) {
      const target = new URL(url);
      if (!request || target.origin + target.pathname !== request.target ||
          ({create:'POST', edit:'PATCH', delete:'DELETE'})[next] !== method) return false;
      if (next !== 'delete' && (!payload || payload.shippingAddress !== true || !matches(payload, request.item) ||
          (next === 'edit' && (payload.id ?? payload.addressId) !== request.id) ||
          [payload.id, payload.addressId].some(value => value && value !== request.id))) return false;
      if (next === 'edit') editedId = request.id;
      next = {create:'edit',edit:'delete',delete:null}[next];
      request = null;
      return true;
    },
    creationSent: () => next !== 'create',
    deletionSent: () => next === null,
  };
}

module.exports = { profileScope, expectedIdentity, isOwner, matches, verifyState, writePermit };
