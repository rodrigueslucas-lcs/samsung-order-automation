const { verifyCartDestination } = require('./dstAddressContracts.cjs');

function words(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function verifyHomeDelivery(cart, collapsed, entered) {
  const summary = ' ' + words(collapsed) + ' ';
  for (const key of ['street', 'number', 'district', 'province', 'department']) {
    const part = words(entered?.[key]);
    if (!part || !summary.includes(' ' + part + ' ')) throw Error('PE_EPP_COLLAPSED_ADDRESS_MISMATCH_' + key);
  }
  verifyCartDestination(cart, { line1: entered.street, line2: entered.number });
}

module.exports = { verifyHomeDelivery };
