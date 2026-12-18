const { s2, statusWindow } = require('./boShippingWindow.cjs');

const ids = { CO: 'SAM-24921', MX: 'SAM-25012' };

function requireRun(market, info, env = process.env) {
  const id = ids[market];
  if (!Object.hasOwn(ids, market) || !info.title.startsWith(id + ' ') || info.retry !== 0 || info.repeatEachIndex !== 0 ||
      env.DST_DIRECT_ORDER_ID !== id || env.TEST_SUITE !== 'DST' || env.DST_PRIORITY !== 'P2' ||
      env.TEST_STORE !== 'BASE_STORE' || env.TEST_MARKET !== market ||
      env.ENVIRONMENT !== 'S2' || env.DST_ENVIRONMENT !== 'S2' || env.BACKOFFICE_ENV !== 's2' ||
      (env.BACKOFFICE_URL && env.BACKOFFICE_URL !== s2) ||
      env.ALLOW_ORDER_SUBMIT !== '1' || env.ALLOW_PAYMENT_SUBMIT !== '1') {
    throw Error('BLOCKED: DST_GUEST_ORDER_PROCESS_REQUIRES_DIRECT_S2_RUN');
  }
  return id;
}

// The storefront calls this only after validating the new public order number.
// Bound the timestamp to this invocation and keep the hold through BO lookup.
function receiptCheck(market, verify, started = Date.now()) {
  let received = false, result;
  return {
    async confirmed(orderCode, submitted) {
      if (received || !Object.hasOwn(ids, market) || typeof orderCode !== 'string' ||
          !new RegExp('^' + market + '\\d{6}-\\d{8}(?:_\\d+)?$').test(orderCode) || submitted < started)
        throw Error('ORDER_PROCESS_CURRENT_GUEST_ORDER_REQUIRED_NO_RETRY');
      received = true;
      const window = statusWindow(orderCode, submitted, Date.now());
      const finalStatus = await verify(window);
      if (finalStatus.trim().replace(/_/g, ' ').toLowerCase() !== 'shipping requested')
        throw Error('ORDER_PROCESS_SHIPPING_REQUESTED_NOT_OBSERVED_NO_RETRY');
      result = { orderCode, finalStatus };
    },
    result() {
      if (!result) throw Error('ORDER_PROCESS_BO_VERIFICATION_REQUIRED');
      return result;
    },
  };
}

module.exports = { requireRun, receiptCheck };
