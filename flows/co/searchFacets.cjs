// Borrow the authenticated WMC browser without launching another profile.
// Keep CDP traffic on Playwright's transport and close only the tab created here.
const { chromium } = require('@playwright/test');
const { setTimeout: delay } = require('node:timers/promises');

async function withSearchTab(run, market = 'co') {
  if (!['co', 'cl', 'pe'].includes(market)) throw Error('Unsupported PreQA search market');
  const endpoint = new URL(process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223');
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(endpoint.hostname) ||
      endpoint.pathname !== '/' || endpoint.username || endpoint.password || !endpoint.port) {
    throw Error('Expected a local PreQA Chrome endpoint');
  }
  const browser = await chromium.connectOverCDP(endpoint.origin, { timeout: 7000 });
  let page;
  try {
    const context = browser.contexts()[0];
    if (!context) throw Error('PreQA browser context unavailable');
    page = await context.newPage();
    await page.bringToFront();
    return await run({
      open: () => page.goto(`https://p6-pre-qa2.samsung.com/${market}/`, { waitUntil: 'domcontentloaded', timeout: 60000 }),
      openListing: async query => {
        const url = new URL(`https://p6-pre-qa2.samsung.com/${market}/aisearch/`);
        url.searchParams.set('searchvalue', query);
        await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
        const actual = new URL(page.url());
        if (actual.origin !== url.origin || actual.pathname !== url.pathname ||
            actual.searchParams.get('searchvalue') !== query) throw Error('PreQA listing unavailable for ' + market);
      },
      typeQuery: text => page.keyboard.insertText(text),
      results: () => page.waitForURL(url => url.origin === 'https://p6-pre-qa2.samsung.com' &&
        url.pathname === `/${market}/aisearch/` && url.searchParams.get('searchvalue') === 'refrigerador',
        { waitUntil: 'domcontentloaded', timeout: 60000 }),
      read: async fn => {
        try {
          return await page.evaluate(fn, market);
        } catch (error) {
          // The filter can replace the document while the poll is reading it.
          // Read the new document once, without repeating the click.
          if (!/Execution context was destroyed/.test(error.message)) throw error;
          await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
          return page.evaluate(fn, market);
        }
      },
      selectFacet: async text => {
        if (market === 'cl' && !/^\d+\s*L$/i.test(text)) throw Error('Expected a CL capacity label');
        const label = market === 'cl'
          ? page.locator('label.checkbox-v3__label[for^="Capacidad"]').filter({ hasText: new RegExp('^\\s*' + text + '\\s*$'), visible: true })
          : page.locator('label.checkbox-v3__label').filter({ hasText: text, visible: true });
        const toggle = label.locator('xpath=ancestor::li[contains(@class,"aisearch-filter__item")][1]')
          .locator('button.aisearch-filter__title-anchor').first();
        if (await toggle.getAttribute('aria-expanded', { timeout: 10000 }) === 'false') {
          await toggle.click({ timeout: 15000 });
        }
        await label.click({ timeout: 15000 });
      },
      click: ({ x, y }) => page.mouse.click(x, y),
      screenshot: () => page.screenshot({ type: 'png' }),
    });
  } finally {
    try { await page?.close(); } finally { await browser.close(); }
  }
}

async function until(read, check, description) {
  const end = Date.now() + 60000;
  do {
    const value = await read(check);
    if (value) return value;
    await delay(350);
  } while (Date.now() < end);
  throw Error('PreQA CO did not show ' + description);
}

async function search({ open, read, click, typeQuery, results }) {
  await open();
  const magnifier = await until(read, function magnifier() {
    if (location.origin !== 'https://p6-pre-qa2.samsung.com' || location.pathname !== '/co/' ||
        document.readyState !== 'complete') return;
    const el = [...document.querySelectorAll('button.gnb__search-btn-js')].find(e => e.offsetWidth);
    if (!el) return;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, 'the home page magnifier');
  await click(magnifier);
  await until(read, () => document.activeElement?.id === 'gnb-search-keyword', 'the focused search box');
  await typeQuery('refrigerador');
  const submit = await until(read, function submit() {
    const el = document.querySelector('button.srd19-gnb-search__btn-search');
    if (!el?.offsetWidth || document.querySelector('#gnb-search-keyword')?.value !== 'refrigerador') return;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, 'the refrigerator query');
  await click(submit);
  await results();
}

function listing(market = 'co') {
  if (location.origin !== 'https://p6-pre-qa2.samsung.com' || location.pathname !== `/${market}/aisearch/` ||
      new URLSearchParams(location.search).get('searchvalue') !== 'refrigerador') return;
  const total = document.querySelector('.aisearch-top__filter--pc .aisearch-top__result');
  const labels = [...document.querySelectorAll('label[for^="Capacidad"]')].filter(el =>
    el.offsetWidth && /^\d+\s*L$/i.test(el.innerText.trim()));
  const cards = [...document.querySelectorAll('.aisearch__item .aisearch-product')].filter(e => e.offsetWidth);
  if (!total?.offsetWidth || !labels.length || !cards.length) return;
  const label = labels.find(el => el.control?.checked) || labels[0];
  const rect = label.getBoundingClientRect();
  return {
    count: Number(total.innerText.match(/\d+/)?.[0]),
    capacity: label.innerText.trim(),
    checked: label.control?.checked,
    left: rect.right <= cards[0].getBoundingClientRect().left,
    ...(market === 'cl' ? {
      available: labels.filter(el => el.control && !el.control.disabled &&
        el.getBoundingClientRect().right <= cards[0].getBoundingClientRect().left).map(el => el.innerText.trim()),
      selected: labels.filter(el => el.control?.checked).map(el => el.innerText.trim()),
    } : {}),
    capacities: cards.map(card => card.querySelector('.aisearch-product__capacity-wrap .is-checked .option-selector-v3__size-text')?.innerText.trim()),
    skus: cards.map(card => card.innerText.match(/Sku Information:\s*([A-Z0-9/-]+)/i)?.[1]),
  };
}

async function filter({ read, click }) {
  const point = await until(read, function capacity() {
    const el = [...document.querySelectorAll('label[for^="Capacidad"]')].find(e =>
      e.offsetWidth && /^\d+\s*L$/i.test(e.innerText.trim()));
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const x = r.x + 12, y = r.y + r.height / 2;
    if (el.contains(document.elementFromPoint(x, y))) return { x, y };
  }, 'a clickable capacity');
  await click(point);
}

module.exports = { withSearchTab, search, listing, filter };
