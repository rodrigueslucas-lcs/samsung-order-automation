function assertPickupMode(cart, market) {
  if (!['CL', 'CO'].includes(market)) throw Error('EPP_PICKUP_MARKET_REQUIRED');
  const modes = (cart.deliveryOrderGroups || []).map(group => group.deliveryMode);
  if (cart.deliveryMode) modes.push(cart.deliveryMode);
  if ((cart.pickupItemsQuantity != null && cart.pickupItemsQuantity !== 1) ||
      modes.some(mode => mode?.pickup === false || /normal|standard|home.deliv/i.test(mode?.code || '') ||
        (mode?.pickup !== true && !/pick.?up|collect|recoge|retiro/i.test(mode?.code || '')))) {
    throw Error(market + '_EPP_PICKUP_CONFLICTING_DELIVERY');
  }
  if (!modes.length && cart.pickupItemsQuantity !== 1 && !cart.pickupStore?.name) {
    throw Error(market + '_EPP_PICKUP_NOT_PERSISTED');
  }
}

module.exports = { assertPickupMode };
