const together = /^(?:Products purchased together|Frequently bought together|Comprados juntos con frecuencia|Productos (?:que se compran|comprados) juntos(?: con frecuencia)?)$/i;

function addonSku(href, source) {
  const sku = /^\/cl\/p\/([A-Z0-9-]+)$/.exec(href)?.[1];
  if (!sku || !source || sku === source) throw Error('CL_CART_DISTINCT_ADDON_SKU_REQUIRED');
  return sku;
}

function verifyAddonLines(cart, source, addon) {
  const expected = addon ? [source, addon] : [source];
  if (new Set(expected).size !== expected.length || !Array.isArray(cart.entries) ||
      cart.entries.length !== expected.length || !cartValue(cart.totalPrice)) {
    throw Error('CL_CART_ADDON_LINES_INVALID');
  }
  for (const sku of expected) {
    const line = cart.entries.find(entry => entry.product?.code === sku);
    if (!sku || line?.quantity !== 1 || line.giveAway || line.isServiceEntry || !cartValue(line.totalPrice)) {
      throw Error('CL_CART_ADDON_PAID_ENTRY_UNPROVEN');
    }
  }
}

function cartValue(price) {
  return price?.currencyIso === 'CLP' && Number.isSafeInteger(price.value) && price.value > 0;
}

module.exports = { together, addonSku, verifyAddonLines };
