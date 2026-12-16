// CO #28 and MX #38. Only the inline Delivery button was affected.
// A missing CTA, broken Cart, overlay, partial clipping or changed CSS is new evidence.
function knownInlineDelivery(market, title, url, samples) {
  const id = { CO: 'SAM-24925', MX: 'SAM-25016' }[market];
  if (!id || !title.startsWith(id + ' ')) return false;
  const u = new URL(url);
  if (u.origin !== 'https://stg2.shop.samsung.com' ||
      u.pathname !== '/' + market.toLowerCase() + '/checkout/one' ||
      u.searchParams.get('step') !== 'CHECKOUT_STEP_DELIVERY') return false;
  const [start, middle, end] = samples;
  return samples.length === 3 && samples.every(s => s.viewportHeight === 844 &&
    s.position === null && s.anchorVisible === false && s.bottom > s.top &&
    Math.abs(s.top + s.scroll - start.top) <= 4) &&
    start.scroll === 0 && middle.scroll > 0 && end.scroll > middle.scroll &&
    start.ratio === 0 && start.top >= start.viewportHeight &&
    middle.ratio === 1 && end.ratio === 0 && end.bottom <= 0;
}
module.exports = { knownInlineDelivery };
