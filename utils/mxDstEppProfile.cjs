const { dialogProfileContract } = require('./dstEppProfile.cjs');

const contract = dialogProfileContract('MX', 'SAM-25018', 'pymesmx', 'MX_EPP_PROFILE_QA_ONLY');

function writePermit(endpoint, baseline, acceptedDeletes) {
  // A first shipping address can become the new default automatically.
  // An established book may have no default. Do not require changing one.
  if (!baseline.some(row => row.shippingAddress === true &&
      (typeof row.defaultAddress === 'boolean' || typeof row.defaultShippingAddress === 'boolean'))) {
    throw Error('BLOCKED: MX_EPP_PROFILE_EXISTING_SHIPPING_REQUIRED');
  }
  return contract.writePermit(endpoint, baseline, acceptedDeletes);
}

function matchesWrite(method, endpoint, href, body, fixture) {
  return body?.defaultAddress === false &&
    ['defaultShippingAddress', 'defaultBillingAddress'].every(key => !(key in body) || body[key] === false) &&
    contract.matchesWrite(method, endpoint, href, body, fixture);
}

module.exports = { ...contract, writePermit, matchesWrite };
