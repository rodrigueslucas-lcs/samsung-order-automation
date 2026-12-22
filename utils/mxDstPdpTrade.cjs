const home = 'https://p6-pre-qa2.samsung.com/mx/';
const pdp = home + 'smartphones/galaxy-s25-ultra/buy/';
const sku = 'SM-S938BZBMLTM';
const shop = 'https://stg2.shop.samsung.com';
const api = 'https://s2-api-cdn.ecom-stg.samsung.com';
const smb = 'https://s2-smb-api-cdn.ecom-stg.samsung.com';
const site = '/tokocommercewebservices/v2/mx/';
const current = site + 'users/current/carts/current';

function assertScope(info, config, env = process.env) {
  if (!info.title.startsWith('SAM-24980 ') || info.retry !== 0 || info.repeatEachIndex !== 0 ||
      config.country !== 'MX' || config.environment !== 'S2' || config.baseUrl.href !== shop + '/mx/' ||
      config.bootstrapUrl.href !== shop + '/getcookie.html' || config.cartUrl.href !== shop + '/mx/cart' ||
      env.DST_DIRECT_TRADE_ID !== 'SAM-24980' || env.PLAYWRIGHT_NO_COPY_PROMPT !== '1' ||
      env.TEST_SUITE !== 'DST' || env.TEST_MARKET !== 'MX' || env.TEST_STORE !== 'BASE_STORE' ||
      env.DST_ENVIRONMENT !== 'S2' || env.DST_PRIORITY !== 'P2' || env.DST_DIRECT_ORDER_ID ||
      env.ENVIRONMENT !== 'S2' || env.MX_QST_ENVIRONMENT !== 'S2' ||
      env.PW_TRACE !== '0' || env.PW_VIDEO !== '0' || env.DEBUG || env.PWDEBUG ||
      env.CI || env.JENKINS_URL || env.BUILD_TAG || env.JENKINS_HOME ||
      !env.AUTH_MARKET_LEASE || env.AUTH_MARKET_LEASE_MARKET !== 'mx' || env.AUTH_MARKET_LEASE_ENVIRONMENT !== 'S2' ||
      ['ORDER_SUBMIT', 'PAYMENT_SUBMIT', 'PROFILE_WRITE', 'REWARDS_REDEEM', 'CRONJOB_RUN']
        .some(key => env['ALLOW_' + key] !== '0')) {
    throw Error('MX_PDP_TRADE_REQUIRES_SINGLE_GUEST_S2');
  }
  if (!/^\d{15}$/.test(env.MX_TRADE_IN_IMEI || '')) throw Error('BLOCKED: MX_TRADE_IN_IMEI_REQUIRED');
}

function operation(method, value) {
  const { origin, pathname } = new URL(value);
  if (method === 'GET' && [api, smb].includes(origin) && pathname === current) return 'read';
  if (method !== 'POST') return null;
  if ([api, smb].includes(origin) && /^\/tokocommercewebservices\/v2\/mx\/[^/]+\/assessment\/TRADE_IN$/.test(pathname)) {
    return 'questions';
  }
  if ([shop, smb].includes(origin) && pathname === current + '/assessment/TRADE_IN/json') return 'assessment';
  if ([api, smb].includes(origin) && pathname === site + 'addToCart/multi/') return 'add';
  return null;
}

function emptyCart(cart) {
  if (typeof cart?.code !== 'string' || !cart.code.trim() || !Array.isArray(cart.entries) || cart.entries.length ||
      cart.totalUnitCount > 0 || cart.hasTradeIn || cart.hasTradeUp || cart.appliedVouchers?.length ||
      cart.externalServiceEntries?.length) throw Error('BLOCKED: MX_PDP_TRADE_EXISTING_OR_UNKNOWN_CART_PRESERVED');
  return cart.code;
}

function verifyCart(cart, code) {
  const line = cart?.entries?.[0];
  const service = line?.selectedAddedServices?.[0];
  const external = cart?.externalServiceEntries?.[0];
  const product = service?.serviceProduct?.code;
  if (!code || cart?.code !== code || cart.entries?.length !== 1 || line?.product?.code !== sku ||
      line.quantity !== 1 || line.isServiceEntry || line.giveAway || !Number.isInteger(line.entryNumber) ||
      line.entryNumber < 0 || cart.hasTradeIn !== true || cart.hasTradeUp || cart.appliedVouchers?.length ||
      line.selectedAddedServices?.length !== 1 || cart.externalServiceEntries?.length !== 1 ||
      service?.serviceType !== 'TRADE_IN' || external?.serviceType !== 'TRADE_IN' ||
      service.quantity !== 1 || external.quantity !== 1 || typeof product !== 'string' || !product.trim() ||
      external.serviceProduct?.code !== product || external.orderEntry?.entryNumber !== line.entryNumber ||
      external.orderEntry?.product?.code !== sku || cart.totalPrice?.currencyIso !== 'MXN' ||
      !Number.isFinite(cart.totalPrice.value) || cart.totalPrice.value <= 0) {
    throw Error('MX_PDP_TRADE_LINKED_SERVICE_REQUIRED');
  }
  return { sku, quantity: 1, service: 'TRADE_IN', currency: 'MXN', persisted: true };
}

function createGate() {
  let phase = 'initial';
  function advance(from, to) {
    if (phase !== from) throw Error('MX_PDP_TRADE_INVALID_SEQUENCE');
    phase = to;
  }
  return {
    startQuestions: () => advance('initial', 'questions'),
    startAssessment: () => advance('questions', 'assessment'),
    startAdd: () => advance('assessed', 'add'),
    consume(action) {
      if (action !== phase) return false;
      if (action === 'assessment') phase = 'assessed';
      else if (action === 'add') phase = 'added';
      else return action === 'questions';
      return true;
    },
    added: () => phase === 'added',
    close: () => { phase = 'closed'; },
  };
}

module.exports = { home, pdp, sku, assertScope, operation, emptyCart, verifyCart, createGate };
