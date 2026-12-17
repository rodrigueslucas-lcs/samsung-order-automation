import { test, expect } from '@playwright/test';
import search from '../co/searchFacets.cjs';

// The staging storefront has no native PLP fixture for this case. Use one
// owned tab in the dedicated PreQA browser, with no cart or order transition.
function peListing() {
  if (location.origin !== 'https://p6-pre-qa2.samsung.com' || location.pathname !== '/pe/aisearch/' ||
      new URLSearchParams(location.search).get('searchvalue') !== 'refrigeradora') return null;
  const total = document.querySelector('.aisearch-top__filter--pc .aisearch-top__result');
  const labels = [...document.querySelectorAll('label')].filter(el =>
    el.offsetWidth && /^\d+%\s*-\s*\d+%$/.test(el.innerText.trim()));
  const cards = [...document.querySelectorAll('.aisearch__item .aisearch-product')].filter(e => e.offsetWidth);
  if (!total?.offsetWidth || !labels.length || !cards.length) return null;
  const label = labels.find(el => el.control?.checked) || labels[0];
  label.scrollIntoView({ block: 'center', behavior: 'instant' });
  const rect = label.getBoundingClientRect();
  const point = { x: rect.left + 14, y: rect.top + rect.height / 2 };
  return {
    count: Number(total.innerText.match(/\d+/)?.[0]),
    range: label.innerText.trim(),
    point: label.contains(document.elementFromPoint(point.x, point.y)) ? point : null,
    checked: label.control?.checked,
    left: label.getBoundingClientRect().right <= cards[0].getBoundingClientRect().left,
    prices: cards.map(card => (card.innerText.match(/S\/\s*[\d,]+\.\d{2}/g) || [])
      .map(text => Number(text.replace(/[^\d.]/g, '')))),
  };
}

export async function provePeFacets(info) {
  await search.withSearchTab(async tab => {
    const current = () => tab.read(peListing);
    const before = await test.step('Open the PE PreQA refrigerator listing and locate the left-side discount filter', async () => {
      await tab.send('Page.navigate', { url: 'https://p6-pre-qa2.samsung.com/pe/aisearch/?searchvalue=refrigeradora' });
      await expect.poll(current, { timeout: 60000 }).toMatchObject({
        left: true, checked: false, point: expect.any(Object),
        prices: expect.arrayContaining([expect.arrayContaining([expect.any(Number)])]),
      });
      const listing = await current();
      expect(listing.count).toBeGreaterThan(1);
      await info.attach('pe-listing', { body: await tab.screenshot(), contentType: 'image/png' });
      return listing;
    });
    await test.step('Apply discount and verify every result against its current and original PEN prices', async () => {
      const [low, high] = before.range.match(/\d+/g).map(Number);
      await tab.click(before.point);
      await expect.poll(async () => {
        const after = await current();
        return after?.checked && after.range === before.range && after.count > 0 && after.count < before.count &&
          after.prices.length === after.count && after.prices.every(([currentPrice, original]) => {
            const discount = 100 * (original - currentPrice) / original;
            return currentPrice > 0 && original > currentPrice && discount >= low && discount <= high;
          });
      }, { timeout: 60000 }).toBe(true);
      const after = await current();
      await info.attach('pe-filtered', { body: await tab.screenshot(), contentType: 'image/png' });
      await info.attach('pe-discount', {
        body: JSON.stringify({ source: 'PreQA2 PE', initial: before.count, ...after }),
        contentType: 'application/json',
      });
    });
  });
}
