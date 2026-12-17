const test = require('node:test');
const assert = require('node:assert/strict');
const { together, addonSku, verifyAddonLines } = require('../../utils/clCartAddons.cjs');

test('Cart add-on needs the purchased-together heading and distinct Chilean SKU', () => {
  for (const title of ['Frequently bought together', 'Comprados juntos con frecuencia', 'Products purchased together']) {
    assert.match(title, together);
  }
  assert.doesNotMatch('También te puede interesar', together);
  assert.equal(addonSku('/cl/p/ADD-ON', 'PHONE'), 'ADD-ON');
  for (const url of ['/co/p/ADD-ON', '/cl/p/PHONE', '/cl/p/', '/cl/p/ITEM?redirect=x']) {
    assert.throws(() => addonSku(url, 'PHONE'), /DISTINCT_ADDON/);
  }
});

test('Only a persisted second paid product with unit quantity qualifies', () => {
  const price = { currencyIso: 'CLP', value: 2000 };
  const line = code => ({ product: { code }, quantity: 1, totalPrice: price });
  const cart = entries => ({ totalPrice: price, entries });
  const source = line('PHONE'), addon = line('ADD-ON');
  verifyAddonLines(cart([source]), 'PHONE');
  verifyAddonLines(cart([addon, source]), 'PHONE', 'ADD-ON');
  for (const changes of [{giveAway:true}, {quantity:2}, {isServiceEntry:true}, {totalPrice:{...price,value:0}},
    {totalPrice:{...price,currencyIso:'COP'}}, {product:{code:'WRONG'}}]) {
    assert.throws(() => verifyAddonLines(cart([source, {...addon, ...changes}]), 'PHONE', 'ADD-ON'), /UNPROVEN/);
  }
  assert.throws(() => verifyAddonLines(cart([source]), 'PHONE', 'ADD-ON'), /LINES_INVALID/);
});
