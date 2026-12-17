const { resolveMxStorefrontScope } = require('./mxStorefrontScope.cjs');

function cashQuote(cart, sku) {
  const total = cart?.totalPrice;
  const rows = cart?.entries;
  if (total?.currencyIso !== 'MXN' || !Number.isFinite(total.value) ||
      total.value <= 0 || total.value > 10001 || !Array.isArray(rows)) {
    throw Error('MX_CASH_VALID_CART_UP_TO_10001_MXN_REQUIRED');
  }
  const paid = rows.filter(row => row.giveAway !== true);
  if (!sku || paid.length !== 1 || paid[0].product?.code !== sku || paid[0].quantity !== 1 ||
      rows.some(row => row.giveAway === true && (row.quantity !== 1 || row.totalPrice?.value !== 0))) {
    throw Error('MX_CASH_CONTROLLED_CART_REQUIRED');
  }
  return { sku, quantity:1, total:total.value, currency:total.currencyIso };
}

function verifyBuyer(details) {
  const params = new Map((details?.params || []).map(p => [p.key, p.value?.value ?? p.value]));
  const buyer = params.get('testUserEmailId');
  if (typeof buyer !== 'string' || !/^[^@\s]+@testuser\.com$/i.test(buyer) ||
      details.submitOrderEnabled !== true || details.totalChanged !== false) {
    throw Error('MX_CASH_TEST_BUYER_AND_STABLE_TOTAL_REQUIRED');
  }
}

function watchCashQuote(page, config) {
  const { apiOrigin, cartPath, url } = resolveMxStorefrontScope(config.cartUrl);
  if (config.environment !== 'S2' || url.hostname !== 'stg2.shop.samsung.com') throw Error('MX_CASH_S2_ONLY');
  let latest;
  const listener = response => {
    const u = new URL(response.url());
    if (response.request().method() === 'GET' && u.origin === apiOrigin && u.pathname === cartPath) {
      latest = response.ok() ? response.json().catch(() => null) : null;
    }
  };
  page.on('response', listener);
  return {
    endpoint: apiOrigin + cartPath + '/paymentmodes/mx-mercadoCash/',
    quote: async () => cashQuote(await latest, config.sku),
    stop: () => page.off('response', listener),
  };
}
module.exports = { cashQuote, verifyBuyer, watchCashQuote };
