// The EPP current cart can report line count (totalItems), unit count
// (totalUnitCount), or both. Every supplied count must match the entries.
function matchesCartUnits(cart, expected) {
  if (!Number.isSafeInteger(expected) || expected < 0 || !Array.isArray(cart?.entries)) return false;
  const lines = Object.hasOwn(cart, 'totalItems');
  const units = Object.hasOwn(cart, 'totalUnitCount');
  if (!lines && !units) return false;
  if (lines && cart.totalItems !== cart.entries.length) return false;
  if (units && cart.totalUnitCount !== expected) return false;
  let sum = 0;
  for (const entry of cart.entries) {
    if (!Number.isSafeInteger(entry?.quantity) || entry.quantity <= 0) return false;
    sum += entry.quantity;
    if (sum > expected) return false;
  }
  return sum === expected;
}

module.exports = { matchesCartUnits };
