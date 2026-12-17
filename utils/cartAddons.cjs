const together = /^(?:Products purchased together|Frequently bought together|Comprados juntos con frecuencia|Productos (?:que se compran|comprados) juntos(?: con frecuencia)?)$/i;

function addonSku(href, source, market) {
  const parts = /^\/(cl|mx|co|pe)\/p\/([A-Z0-9-]+)$/.exec(href);
  const sku = parts && parts[1].toUpperCase() === market && parts[2];
  if (!sku || !source || sku === source) throw Error('CART_DISTINCT_ADDON_SKU_REQUIRED');
  return sku;
}

function verifyAddonLines(cart, source, addon, market) {
  const expected = addon ? [source, addon] : [source];
  if (new Set(expected).size !== expected.length || !Array.isArray(cart.entries) ||
      cart.entries.length !== expected.length || !cartValue(cart.totalPrice, market)) {
    throw Error('CART_ADDON_LINES_INVALID');
  }
  for (const sku of expected) {
    const line = cart.entries.find(entry => entry.product?.code === sku);
    if (!sku || line?.quantity !== 1 || line.giveAway || line.isServiceEntry || !cartValue(line.totalPrice, market)) {
      throw Error('CART_ADDON_PAID_ENTRY_UNPROVEN');
    }
  }
}

const currencies = { CL: 'CLP', MX: 'MXN', PE: 'PEN', CO: 'COP' };
function cartValue(price, market) {
  return Object.hasOwn(currencies, market) && price?.currencyIso === currencies[market] &&
    Number.isFinite(price.value) && price.value > 0 && (market !== 'CL' || Number.isSafeInteger(price.value));
}

module.exports = { currencies, together, addonSku, verifyAddonLines };
