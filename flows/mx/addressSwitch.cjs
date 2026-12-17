const { addressParts, normalized } = require('../../utils/dstAddressContracts.cjs');

// SAM-24991 uses this QA street pattern with the same postal lookup. For
// SAM-25000 it stays in checkout only. Never create or delete profile rows.
function unsavedDestination(saved, now = Date.now()) {
  const previous = [...addressParts(saved), normalized(saved.formattedAddress)].join(' ');
  const normal = { postalCode: '01000', street: 'Avenida Revolucion', exteriorNumber: '1000' };
  const overlaps = street => previous.includes(normalized(street)) && previous.includes(normal.exteriorNumber);
  if (!overlaps(normal.street)) return normal;
  const street = 'QA AUTOMATION MX QST ' + now;
  if (overlaps(street)) throw Error('MX_DISTINCT_CHECKOUT_DESTINATION_REQUIRED');
  return { ...normal, street };
}

module.exports = { unsavedDestination };
