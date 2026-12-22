// Base Store only. EPP entitlements have a separate programme matrix.
const markets = Object.freeze(['mx', 'pe', 'co', 'cl']);
const slots = Object.freeze(['primary', 'second']);
const SLOTS = Object.freeze(Object.fromEntries(markets.map(market => [market, slots])));

function peSlot(env = process.env) {
  const slot = String(env.PE_AUTH_SLOT || 'primary').toLowerCase();
  if (!slots.includes(slot)) throw Error('Unsupported PE auth slot.');
  return slot;
}

module.exports = { markets, SLOTS, peSlot };
