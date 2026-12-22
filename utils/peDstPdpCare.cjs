const shop = 'https://stg2.shop.samsung.com';

function allowedPage(value, config) {
  const url = new URL(value);
  return url.origin === shop && !url.username && !url.password &&
    [config.setupUrl, config.baseUrl, config.pdpUrl, config.cartUrl].some(page => page.pathname === url.pathname);
}

function assertScope(info, config, env = process.env) {
  if (!info.title.startsWith('SAM-25071 ') || info.retry || info.repeatEachIndex ||
      !config.sku || config.pdpUrl?.href !== shop + '/pe/p/' + encodeURIComponent(config.sku) ||
      config.market !== 'PE' || config.environment !== 'S2' || config.baseUrl.href !== shop + '/pe/' ||
      config.cartUrl.href !== shop + '/pe/cart' || config.setupUrl.href !== shop + '/getcookie.html' ||
      env.TEST_MARKET !== 'PE' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.DST_ENVIRONMENT !== 'S2' || env.DST_PRIORITY !== 'P2' || env.DST_DIRECT_ORDER_ID ||
      [env.ALLOW_PAYMENT_SUBMIT, env.ALLOW_ORDER_SUBMIT, env.ALLOW_PROFILE_WRITE,
        env.ALLOW_REWARDS_REDEEM, env.ALLOW_CRONJOB_RUN].some(v => v === '1')) {
    throw Error('PE_PDP_CARE_REQUIRES_GUEST_S2');
  }
}

module.exports = { assertScope, allowedPage };
