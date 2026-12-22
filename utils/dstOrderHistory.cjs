const id = 'SAM-24966';
function requireMxOrderHistory(config, info, env = process.env) {
  const origin = 'https://stg2.shop.samsung.com';
  if (env.DST_DIRECT_ORDER_ID !== id || env.DST_ENVIRONMENT !== 'S2' ||
      env.TEST_MARKET !== 'MX' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.DST_PRIORITY !== 'P2' || env.ALLOW_PAYMENT_SUBMIT !== '1' || env.ALLOW_ORDER_SUBMIT !== '1' ||
      (env.MX_AUTH_SLOT || 'primary') !== 'primary' ||
      info.retry !== 0 || info.repeatEachIndex !== 0 || !info.title.startsWith(id + ' ') ||
      config.environment !== 'S2' || config.baseUrl.href !== origin + '/mx/' ||
      config.cartUrl.href !== origin + '/mx/cart' || config.bootstrapUrl.href !== origin + '/getcookie.html' ||
      !/^[A-Za-z0-9-]+$/.test(config.sku) || config.pdpUrl.href !== origin + '/mx/p/' + config.sku) {
    throw Error('BLOCKED: MX_HISTORY_DIRECT_S2_REQUIRED');
  }
}
function mxHistoryProof(before, current, after) {
  const valid = code => /^MX\d{6}-\d{8}(?:_\d+)?$/.test(code);
  if (!valid(current) || before.some(code => code.split('_')[0] === current.split('_')[0]) ||
      !after.includes(current)) return false;
  return before.some(code => valid(code) && after.includes(code) && code.split('_')[0] !== current.split('_')[0]);
}

// Angular populates the list after DOMContentLoaded. Sample the rendered list
// throughout each interval, including the final one, before a new GET.
async function observeHistory(orders, before, current, { attempts = 5, samples = 15, interval = 1000 } = {}) {
  const reads = [];
  for (let n = 0; n < attempts; n++) {
    await orders.openMyOrders();
    for (let i = 0; i <= samples; i++) {
      if (i) await orders.page.waitForTimeout(interval);
      const visible = await orders.visibleOrderCodes();
      const proven = mxHistoryProof(before, current, visible);
      if (proven || i === samples) reads.push({
        attempt: n + 1, sample: i, count: visible.length, currentVisible: visible.includes(current), proven,
      });
      if (proven) return reads;
    }
  }
  return reads;
}
module.exports = { requireMxOrderHistory, mxHistoryProof, observeHistory };
