// CL's history displays the native order ID, including the suffix. Separate
// submissions can share the same public number (CL #27 had 13 IDs, 9 roots).
const orderId = /^CL\d{6}-\d{8}(?:_\d+)?$/;

function visibleIds(labels) {
  const ids = labels.map(label => label.match(/\bCL\d{6}-\d{8}(?:_\d+)?\b/)?.[0]);
  return [...new Set(ids.filter(Boolean))];
}

function previousOrders(ids, baseline) {
  return ids.filter(id => orderId.test(id) && (!baseline || baseline.has(id)));
}

function showsCurrentAndPrevious(ids, code, prior) {
  return orderId.test(code) && !prior.includes(code) && ids.includes(code) &&
    prior.some(previous => previous !== code && orderId.test(previous) && ids.includes(previous));
}

module.exports = { visibleIds, previousOrders, showsCurrentAndPrevious };
