const { requirePurchase } = require('./peDstEppReceipt.cjs');

const endpoint = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' +
  'pe_membership_vip/users/current/carts/current/deliverymodes/updateDeliveryEntriesStorePickup';

function isPickupUpdate(response) {
  return response.request().method() === 'POST' && response.url().split('?')[0] === endpoint;
}

function matchesContact(text, phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!/^(?:51)?9\d{8}$/.test(digits)) return false;
  const local = digits.slice(-9);
  return String(text || '').split(/\r?\n/).some(line =>
    new RegExp('(?:^|\\D)(?:51)?' + local + '(?!\\d)').test(line.replace(/[ ()-]/g, '')));
}

function assertPickupCart(cart, sku, code) {
  if (!code) throw Error('PE_EPP_PICKUP_CART_REQUIRED');
  requirePurchase(cart, sku, code);
  const modes = (cart.deliveryOrderGroups || []).map(group => group.deliveryMode);
  if (cart.deliveryMode) modes.push(cart.deliveryMode);
  if ((cart.pickupItemsQuantity != null && cart.pickupItemsQuantity !== 1) ||
      modes.some(mode => !mode || mode.pickup === false ||
        /normal|standard|regular|home.deliv/i.test(mode.code || '') ||
        (mode.pickup !== true && !/pick.?up|collect|recojo|retiro/i.test(mode.code || '')))) {
    throw Error('PE_EPP_PICKUP_CONFLICTING_DELIVERY');
  }
  if (!modes.length && cart.pickupItemsQuantity !== 1) throw Error('PE_EPP_PICKUP_NOT_PERSISTED');
}

module.exports = { isPickupUpdate, matchesContact, assertPickupCart };
