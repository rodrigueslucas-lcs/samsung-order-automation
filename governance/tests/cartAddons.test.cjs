const test = require('node:test');
const assert = require('node:assert/strict');
const { together, addonSku, verifyAddonLines } = require('../../utils/cartAddons.cjs');

test('Cart add-on needs the purchased-together heading and distinct Chilean SKU', () => {
  for (const title of ['Frequently bought together', 'Comprados juntos con frecuencia', 'Products purchased together',
    'A menudo se compran juntos']) {
    assert.match(title, together);
  }
  assert.doesNotMatch('También te puede interesar', together);
  assert.doesNotMatch('También te podría gustar', together);
  assert.doesNotMatch('A menudo se compran juntos con otra promoción', together);
  assert.equal(addonSku('/cl/p/ADD-ON', 'PHONE', 'CL'), 'ADD-ON');
  for (const url of ['/co/p/ADD-ON', '/cl/p/PHONE', '/cl/p/', '/cl/p/ITEM?redirect=x']) {
    assert.throws(() => addonSku(url, 'PHONE', 'CL'), /DISTINCT_ADDON/);
  }
});

test('Only a persisted second paid product with unit quantity qualifies', () => {
  const price = { currencyIso: 'CLP', value: 2000 };
  const line = code => ({ product: { code }, quantity: 1, totalPrice: price });
  const cart = entries => ({ totalPrice: price, entries });
  const source = line('PHONE'), addon = line('ADD-ON');
  verifyAddonLines(cart([source]), 'PHONE', null, 'CL');
  verifyAddonLines(cart([addon, source]), 'PHONE', 'ADD-ON', 'CL');
  for (const changes of [{giveAway:true}, {quantity:2}, {isServiceEntry:true}, {totalPrice:{...price,value:0}},
    {totalPrice:{...price,currencyIso:'COP'}}, {product:{code:'WRONG'}}]) {
    assert.throws(() => verifyAddonLines(cart([source, {...addon, ...changes}]), 'PHONE', 'ADD-ON', 'CL'), /UNPROVEN/);
  }
  assert.throws(() => verifyAddonLines(cart([source]), 'PHONE', 'ADD-ON', 'CL'), /LINES_INVALID/);
});

test('Each guest cart validates its own SKU path and currency', () => {
  for (const [market, currencyIso] of Object.entries({ PE: 'PEN', MX: 'MXN', CO: 'COP' })) {
    const price = { currencyIso, value: 29.50 };
    const product = code => ({ product: { code }, totalPrice: price, quantity: 1 });
    const cart = { entries: [product('PHONE'), product('BUDS')], totalPrice: price };
    assert.equal(addonSku('/' + market.toLowerCase() + '/p/BUDS', 'PHONE', market), 'BUDS');
    assert.throws(() => addonSku('/cl/p/BUDS', 'PHONE', market));
    verifyAddonLines(cart, 'PHONE', 'BUDS', market);
    assert.throws(() => verifyAddonLines(cart, 'PHONE', 'BUDS', 'CL'));
  }
});


const titles = {
  CO: 'Products purchased together',
  CL: 'A menudo se compran juntos',
  MX: 'Frequently bought together',
  PE: 'Comprados juntos con frecuencia',
};
for (const [market, title] of Object.entries(titles)) test(market + ' cart keeps the selected paid add-on across carousel reordering', async t => {
  const { chromium } = require('@playwright/test');
  const { guestAddonCard } = require('../../utils/cartAddons.cjs');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const path = '/' + market.toLowerCase() + '/p/';
  const card = (sku, status = '') => `<app-product-v2>
    <a data-an-la="display name click" href="${path}${sku}">${sku}</a>
    <button data-an-la="add to cart" ${status} onclick="window.clicks.push('${sku}')">Add</button>
  </app-product-v2>`;
  await page.setContent(`<script>window.clicks=[]</script>
    <app-product-recommendation-v2><h2>También te puede interesar</h2>${card('GENERIC')}</app-product-recommendation-v2>
    <app-product-recommendation-v2 id="pair"><h2>${title}</h2>
      ${card('PHONE')}${card('GONE','disabled')}${card('HIDDEN','hidden')}${card('BUDS')}${card('WATCH')}
    </app-product-recommendation-v2>`);
  const choice = await guestAddonCard(page, 'PHONE', market);
  assert.equal(choice.sku, 'BUDS');
  await page.locator('#pair').evaluate(pair => pair.prepend(pair.lastElementChild));
  await choice.button.click({ timeout: 10000 });
  assert.deepEqual(await page.evaluate(() => window.clicks), ['BUDS']);
  await page.locator('#pair').evaluate(pair => pair.remove());
  await assert.rejects(guestAddonCard(page, 'PHONE', market), /TOGETHER_SECTION_REQUIRED/);
  assert.deepEqual(await page.evaluate(() => window.clicks), ['BUDS']);
  for (const suffix of ['', '-v2']) {
    await page.setContent(`<app-product-carousel${suffix}><h2>${title}</h2>
      <app-product-tile${suffix}>
        <a class="product-tile__name-link" href="${path}WATCH">Watch</a>
        <button data-an-la="add to cart" onclick="this.disabled=true">Add</button>
      </app-product-tile${suffix}>
    </app-product-carousel${suffix}>`);
    const tile = await guestAddonCard(page, 'PHONE', market);
    assert.equal(tile.sku, 'WATCH');
    await tile.button.click({ timeout: 5000 });
    assert.equal(await page.getByRole('button').isDisabled(), true);
  }
});
