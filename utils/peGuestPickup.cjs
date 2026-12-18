const id = 'SAM-25091';
const store = 'https://stg2.shop.samsung.com/pe/';
const update = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts/current/deliverymodes/updateDeliveryEntriesStorePickup';

function assertDirect(config, info, env = process.env) {
  if (env.DST_DIRECT_ORDER_ID !== id || env.TEST_MARKET !== 'PE' || env.TEST_SUITE !== 'DST' ||
      env.TEST_STORE !== 'BASE_STORE' || env.DST_ENVIRONMENT !== 'S2' || env.DST_PRIORITY !== 'P2' ||
      env.ALLOW_ORDER_SUBMIT !== '1' || env.ALLOW_PAYMENT_SUBMIT !== '1' ||
      env.ALLOW_REWARDS_REDEEM === '1' || env.ALLOW_PROFILE_WRITE === '1' ||
      !info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      config.environment !== 'S2' || config.baseUrl.href !== store ||
      config.cartUrl.href !== store + 'cart' || !/^[A-Z0-9-]+$/.test(config.sku) ||
      config.pdpUrl.href !== store + 'p/' + config.sku) throw Error('BLOCKED: PE_PICKUP_DIRECT_S2_REQUIRED');
}

function isPickupUpdate(response) {
  return response.request().method() === 'POST' && response.url().split('?')[0] === update;
}

function matchesCollapsed(text) {
  const value = text.replace(/\s+/g, ' ');
  return /(?:recojo en tienda|punto de recojo|retiro en tienda)/i.test(value) &&
    /\bMiraflores\b/i.test(value) && /Santa Cruz\s+827\b/i.test(value);
}

module.exports = { id, assertDirect, isPickupUpdate, matchesCollapsed };
