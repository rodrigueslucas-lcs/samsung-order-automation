const { dialogProfileContract } = require('./dstEppProfile.cjs');

const contract = dialogProfileContract('MX', 'SAM-25018', 'pymesmx', 'MX_EPP_PROFILE_QA_ONLY');

function writePermit(endpoint, baseline) {
  // A first shipping address can become the new default automatically.
  if (!baseline.some(row => row.shippingAddress !== false &&
      (row.defaultShippingAddress === true || row.defaultAddress === true))) {
    throw Error('BLOCKED: MX_EPP_PROFILE_EXISTING_DEFAULT_SHIPPING_REQUIRED');
  }
  return contract.writePermit(endpoint, baseline);
}

module.exports = { ...contract, writePermit };
