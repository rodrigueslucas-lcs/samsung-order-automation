function publicCode(value) {
  return typeof value === 'string' && /^PE\d{6}-\d{8}(?:_\d+)?$/.test(value) ? value.split('_')[0] : null;
}
function codes(history) {
  const rows = [history?.currentOrders, history?.previousOrders].filter(Array.isArray).flat();
  return [...new Set(rows.map(row => publicCode(row.code)).filter(Boolean))];
}
function visiblePrevious(prior, visible) {
  return visible.map(publicCode).some(code => code && prior.includes(code));
}
function hasBoth(prior, history, visible, code) {
  const current = codes(history);
  return !!publicCode(code) && !prior.includes(code) && current.includes(code) &&
    visible.map(publicCode).includes(code) && visiblePrevious(prior.filter(value => current.includes(value)), visible);
}
function onlyMatch(visible, code) {
  return !!publicCode(code) && visible.length > 0 && visible.every(value => publicCode(value) === code);
}
module.exports = { codes, visiblePrevious, hasBoth, onlyMatch };
