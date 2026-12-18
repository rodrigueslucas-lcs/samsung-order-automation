const id = 'SAM-24877';
const origin = 'https://stg2.shop.samsung.com';

function requireCoOrderHistory(config, info, env = process.env) {
  if (env.DST_DIRECT_ORDER_ID !== id || env.DST_ENVIRONMENT !== 'S2' ||
      env.TEST_MARKET !== 'CO' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.DST_PRIORITY !== 'P2' || env.ALLOW_PAYMENT_SUBMIT !== '1' || env.ALLOW_ORDER_SUBMIT !== '1' ||
      (env.CO_AUTH_SLOT || 'primary') !== 'primary' || info.retry !== 0 || info.repeatEachIndex !== 0 ||
      !info.title.startsWith(id + ' ') || config.environment !== 'S2' || config.market !== 'CO' ||
      config.baseUrl.href !== origin + '/co/' || config.cartUrl.href !== origin + '/co/cart' ||
      config.setupUrl.href !== origin + '/getcookie.html' || !/^[A-Za-z0-9-]+$/.test(config.sku) ||
      config.pdpUrl.href !== origin + '/co/p/' + config.sku) {
    throw Error('BLOCKED: CO_HISTORY_DIRECT_S2_REQUIRED');
  }
}

function coHistoryProof(before, current, after) {
  const valid = code => /^CO\d{6}-\d{8}(?:_\d+)?$/.test(code);
  const sameOrder = code => code.split('_')[0] === current.split('_')[0];
  if (!valid(current) || before.some(sameOrder) || !after.includes(current)) return false;
  return before.some(code => valid(code) && after.includes(code));
}

module.exports = { requireCoOrderHistory, coHistoryProof };
