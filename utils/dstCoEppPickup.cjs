const { assertPickupMode } = require('./dstEppPickup.cjs');
const storeName = /\bCasa\s+Samsung\b/i;
const pickupName = /\b(?:recoge(?:r)?|recogida|retiro|pick[ -]?up)\b/i;

function assertPickup(cart, sku, previousCode) {
  const source = cart?.entries?.[0];
  if (!cart?.code || (previousCode && previousCode !== cart.code) || !sku || cart.entries?.length !== 1 ||
      source?.product?.code !== sku || source.quantity !== 1 || source.isServiceEntry || source.giveAway ||
      cart.totalPrice?.currencyIso !== 'COP' || !(cart.totalPrice.value > 0) || !Number.isSafeInteger(cart.totalPrice.value)) {
    throw Error('CO_EPP_PICKUP_PAID_CART_REQUIRED');
  }
  assertPickupMode(cart, 'CO');
  return cart.code;
}

function verifySummary(mode, store) {
  if (!pickupName.test(mode) || /a domicilio|env[ií]o normal/i.test(mode) || !storeName.test(store)) {
    throw Error('CO_EPP_PICKUP_COLLAPSED_SUMMARY_REQUIRED');
  }
}

module.exports = { storeName, pickupName, assertPickup, verifySummary };
