const { S2_OPERATIONAL_PROGRAMMES } = require('../config/markets/epp');

const ids = { MX: 'SAM-25050', PE: 'SAM-25143', CO: 'SAM-24958', CL: 'SAM-24869' };
const shop = 'https://stg2.shop.samsung.com';
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com';
const bootstrap = shop + '/getcookie.html';

function routeFor(config, id) {
  const { market, program, sku } = config;
  if (!Object.hasOwn(ids, market) || ids[market] !== id || config.environment !== 'S2' ||
      config.authSlot !== 'primary' || program !== S2_OPERATIONAL_PROGRAMMES[market] ||
      (config.apiSite && config.apiSite !== program) || typeof sku !== 'string' || !/^[A-Z0-9][A-Z0-9/-]+$/i.test(sku)) {
    throw Error('BLOCKED: EPP_TRACK_FIRST_PROGRAMME_REQUIRED');
  }
  const root = shop + '/' + market.toLowerCase() + '/multistore/' + program + '/' + program + '/';
  if (config.rootUrl?.href !== root || config.cartUrl?.href !== root + 'cart') {
    throw Error('BLOCKED: EPP_TRACK_WRONG_STOREFRONT');
  }
  return Object.freeze({ market, program, sku, root, orders: root + 'mypage/orders' });
}

function confirmedOrder(scope, runId, started, record, supplied, now = Date.now()) {
  const format = new RegExp('^' + scope.market + '\\d{6}-\\d{8}(?:_\\d+)?$');
  const valid = item => item?.status === 'CONFIRMED' && item.market === scope.market &&
    item.environment === 'S2' && (!item.program || item.program === scope.program) &&
    ['card', 'transfer'].includes(item.kind) && item.runId === runId && !!runId &&
    typeof item.orderCode === 'string' && format.test(item.orderCode) &&
    Date.parse(item.at) >= started && Date.parse(item.at) <= now;
  if (!valid(record) || !valid(supplied) || record.orderCode !== supplied.orderCode ||
      record.at !== supplied.at || record.kind !== supplied.kind) {
    throw Error('EPP_TRACK_SAME_RUN_CONFIRMATION_REQUIRED_NO_RETRY');
  }
  return record.orderCode.split('_')[0];
}

function exactOrder(order) {
  // An adjacent digit or a different split suffix must not match a partial ID.
  return new RegExp('(?:^|[^A-Z0-9_])' + order + '(?=$|[^A-Z0-9_])', 'i');
}

// This private context has no EPP checkout session. Only the two explicit
// programme-bound lookups can write, once each and in that order.
function lookupGuard(scope) {
  const base = api + '/tokocommercewebservices/v2/' + scope.program + '/guest/';
  const actions = ['sendOrderOtp', 'trackOrderAuthenticate'];
  let index = 0, armed = false, pending, denied = false;
  function allow(request, navigation = false) {
    const url = new URL(request.url());
    const path = url.origin + url.pathname;
    if (navigation) {
      if (request.method() === 'GET' && (url.href === bootstrap || path === scope.orders ||
          (index === 2 && path.startsWith(scope.root + 'mypage/')))) return true;
      denied = true;
      return false;
    }
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      if (url.pathname.startsWith('/tokocommercewebservices/')) {
        return url.origin === api && url.pathname.startsWith('/tokocommercewebservices/v2/' + scope.program + '/');
      }
      return url.origin !== 'https://account.samsung.com';
    }
    if (!denied && armed && request.method() === 'POST' && path === base + actions[index]) {
      armed = false;
      pending = request;
      index++;
      return true;
    }
    if (url.pathname.startsWith('/tokocommercewebservices/')) denied = true;
    return false;
  }
  function ready() {
    if (denied || pending || armed) throw Error('EPP_TRACK_UNVERIFIED_REQUEST_NO_RETRY');
  }
  function arm(action) {
    ready();
    if (index >= actions.length || actions[index] !== action) throw Error('EPP_TRACK_WRONG_PHASE_NO_RETRY');
    armed = true;
  }
  const matches = response => !!pending && response.request() === pending;
  function accepted(response) {
    if (denied || !matches(response) || !response.ok()) throw Error('EPP_TRACK_REQUEST_REJECTED_NO_RETRY');
    pending = undefined;
  }
  return { allow, arm, matches, accepted, ready };
}

module.exports = { bootstrap, routeFor, confirmedOrder, exactOrder, lookupGuard };
