const { verifyCartDestination } = require('./dstAddressContracts.cjs');

function words(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function matchesAddress(text, address) {
  const value = ' ' + words(text) + ' ';
  return ['number', 'street', 'commune', 'region'].every(key => {
    const part = words(address?.[key]);
    return part && value.includes(' ' + part + ' ');
  });
}

function verifyDestination(cart, address) {
  // The CL form binds line1 to house number and line2 to street.
  verifyCartDestination(cart, { line1: address.number, line2: address.street });
  if (words(cart.deliveryAddress.town) !== words(address.commune) ||
      cart.deliveryAddress.country?.isocode !== 'CL') throw Error('CL_EPP_HOME_LOCATION_MISMATCH');
}

module.exports = { matchesAddress, verifyDestination };
