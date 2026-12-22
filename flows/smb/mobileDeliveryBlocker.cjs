// CO #28 and MX #38. Only the inline Delivery button was affected.
// A missing CTA, broken Cart, overlay, partial clipping or changed CSS is new evidence.
function isDelivery(market, title, url) {
  const id = { CO: 'SAM-24925', MX: 'SAM-25016' }[market];
  if (!id || !title?.startsWith(id + ' ') || !url) return false;
  const u = new URL(url);
  return u.origin === 'https://stg2.shop.samsung.com' &&
    u.pathname === '/' + market.toLowerCase() + '/checkout/one' &&
    u.searchParams.get('step') === 'CHECKOUT_STEP_DELIVERY';
}
function knownInlineDelivery(market, title, url, samples) {
  // CO SAM-24925 tests sticky behavior itself. Scrolling to an inline CTA
  // is possible, but a non-sticky button must fail the functional assertion.
  if (market !== 'MX' || !isDelivery(market, title, url)) return false;
  const [start, middle, end] = samples;
  return samples.length === 3 && samples.every(s => s.viewportHeight === 844 &&
    s.position === null && s.anchorVisible === false && s.bottom > s.top &&
    Math.abs(s.top + s.scroll - start.top) <= 4) &&
    start.scroll === 0 && middle.scroll > 0 && end.scroll > middle.scroll &&
    start.ratio === 0 && start.top >= start.viewportHeight &&
    middle.ratio === 1 && end.ratio === 0 && end.bottom <= 0;
}
function inlineProbeOffset(market, samples) {
  if (market !== 'MX' || samples.length !== 3) return null;
  const [start, middle, end] = samples;
  if (!samples.every(s => s.viewportHeight === 844 && s.position === null && s.anchorVisible === false &&
      s.bottom > s.top && Math.abs(s.top + s.scroll - start.top) <= 4) ||
      start.scroll !== 0 || middle.scroll <= 0 || end.scroll <= middle.scroll ||
      start.ratio !== 0 || start.top < start.viewportHeight || end.ratio !== 0 || end.bottom > 0) return null;
  // MX #44: 2.89 px of a 40 px CTA were visible at 50% scroll.
  // Only probe if the bottom edge alone accounts for the exact visible area.
  const visible = Math.max(0, middle.viewportHeight - middle.top);
  if (middle.top <= 0 || middle.bottom <= middle.viewportHeight ||
      middle.ratio !== visible / (middle.bottom - middle.top)) return null;
  const offset = Math.round((start.top + start.bottom - start.viewportHeight) / 2);
  return offset > middle.scroll && offset < end.scroll ? offset : null;
}
// MX #45: saved addresses expanded between the first and second samples.
// CO S2 guest: the Delivery button moved from document y=920 to 918 to
// 926px. Only remeasure this fully offscreen / visible / offscreen pattern.
// Never classify a moving inline button from a mixture of two layouts.
function shiftedInlineDelivery(market, samples, title, url) {
  if (samples.length !== 3) return false;
  const [start, middle, end] = samples;
  const coDelivery = market === 'CO' && isDelivery(market, title, url) &&
    start.scroll === 0 && middle.scroll > 0 && end.scroll > middle.scroll &&
    start.ratio === 0 && start.top >= start.viewportHeight &&
    middle.ratio === 1 && end.ratio === 0 && end.bottom <= 0;
  return (market === 'MX' || coDelivery) &&
    samples.every(s => s.viewportHeight === 844 && s.position === null &&
      s.anchorVisible === false && s.bottom > s.top) &&
    samples.some(s => Math.abs(s.top + s.scroll - samples[0].top) > 4);
}
function describeVisibility(samples, probe) {
  const ratios = samples.map(sample => sample.ratio).join('/');
  const measurement = 'viewport ratios ' + ratios + ' at 0%, 50% and 100% scroll';
  return probe ? measurement + '. Additional probe at ' + probe.scroll + 'px had ratio ' + probe.ratio : measurement;
}
module.exports = { describeVisibility, knownInlineDelivery, inlineProbeOffset, shiftedInlineDelivery };
