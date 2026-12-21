const { eppProfileContract } = require('./dstEppProfile.cjs');
const { matches, verifyState } = require('./dstBaseProfile.cjs');

const contract = eppProfileContract('CO', 'SAM-24927', 'co_epp_agre', 'CO_EPP_PROFILE_QA_ONLY');

// The EPP guard owns the endpoint, operation sequence and server-assigned ID.
// Also bind the outbound CO form to the non-default shipping fixture.
function matchesWrite(method, endpoint, href, body, fixture) {
  if (!fixture || !body || body.shippingAddress !== true || !matches(body, fixture)) return false;
  const url = new URL(href);
  const target = url.origin + url.pathname;
  if (method === 'POST') return target === endpoint && !body.id && !body.addressId;
  const id = body.id ?? body.addressId;
  return method === 'PATCH' && typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id) &&
    target === endpoint + '/' + id && [body.id, body.addressId].every(value => !value || value === id);
}

module.exports = { ...contract, matches, verifyState, matchesWrite };
