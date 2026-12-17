const test = require('node:test');
const assert = require('node:assert/strict');
const { together, addonSku, verifyAddonLines } = require('../../utils/cartAddons.cjs');

test('Cart add-on needs the purchased-together heading and distinct Chilean SKU', () => {
  for (const title of ['Frequently bought together', 'Comprados juntos con frecuencia', 'Products purchased together']) {
    assert.match(title, together);
  }
  assert.doesNotMatch('También te puede interesar', together);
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
