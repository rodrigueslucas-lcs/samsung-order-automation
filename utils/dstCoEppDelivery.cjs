const { addressParts, normalized, verifyCartDestination } = require('./dstAddressContracts.cjs');

function verifyStandard(cart, expected, text) {
  if (!expected?.id) throw Error('CO_EPP_SAVED_ADDRESS_REQUIRED');
  verifyCartDestination(cart, expected);
  const modes = (cart.deliveryOrderGroups || []).map(group => group.deliveryMode);
  if (cart.deliveryMode) modes.push(cart.deliveryMode);
  if (!modes.length || modes.some(mode => mode.code !== 'co-Normal-9-11')) {
    throw Error('CO_EPP_STANDARD_SERVICE_REQUIRED');
  }
  const visible = normalized(text);
  if (!addressParts(expected).every(part => visible.includes(part))) {
    throw Error('CO_EPP_VISIBLE_ADDRESS_MISMATCH');
  }
}

module.exports = { verifyStandard };
