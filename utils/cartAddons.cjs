const together = /^(?:Products purchased together|Frequently bought together|Comprados juntos con frecuencia|A menudo se compran juntos|Productos (?:que se compran|comprados) juntos(?: con frecuencia)?)$/i;

function addonSku(href, source, market) {
  const parts = /^\/(cl|mx|co|pe)\/p\/([A-Z0-9-]+)$/.exec(href);
  const sku = parts && parts[1].toUpperCase() === market && parts[2];
  if (!sku || !source || sku === source) throw Error('CART_DISTINCT_ADDON_SKU_REQUIRED');
  return sku;
}

function guestAddonSection(page) {
  return page.locator('app-product-recommendation-v2, app-product-carousel, app-product-carousel-v2').filter({
    has: page.getByRole('heading', { name: together }),
  });
}

// The first carousel card can be the source SKU. Capture the chosen link
// and bind the action to it, not to a position that changes on slide rotation.
async function guestAddonCard(page, source, market) {
  const section = guestAddonSection(page);
  if (await section.count() !== 1) throw Error('CART_TOGETHER_SECTION_REQUIRED');
  const action = 'button[data-an-la="add to cart"]:enabled:visible';
  const link = 'a:is([data-an-la="display name click"], .product-tile__name-link)';
  const cards = section.locator('app-product-v2, app-product-tile, app-product-tile-v2')
    .filter({ visible: true, has: page.locator(action) });
  const candidates = await cards.evaluateAll((items, selector) => items.map(item => {
    const links = item.querySelectorAll(selector);
    return links.length === 1 ? links[0].getAttribute('href') : null;
  }), link);
  for (const href of candidates) {
    if (!href || href === '/' + market.toLowerCase() + '/p/' + source) continue;
    const sku = addonSku(href, source, market);
    // addonSku limits the href to the exact market path and a strict SKU.
    const target = cards.filter({ has: page.locator(link + '[href="' + href + '"]') });
    const button = target.locator(action);
    if (await button.count() === 1) return { sku, button };
  }
  throw Error('CART_DISTINCT_ADDON_SKU_REQUIRED');
}

function programmeAddonSku(href, config) {
  const { rootUrl, sku, market } = config;
  const url = new URL(href, rootUrl);
  if (config.environment !== 'S2' || url.origin !== 'https://stg2.shop.samsung.com' ||
      url.origin !== rootUrl.origin || url.username || url.password || url.search || url.hash ||
      !url.pathname.startsWith(rootUrl.pathname)) {
    throw Error('CART_ADDON_PROGRAMME_LINK_REQUIRED');
  }
  const path = url.pathname.slice(rootUrl.pathname.length);
  return addonSku('/' + market.toLowerCase() + '/' + path.replace(/\/$/, ''), sku, market);
}

// Track requests, not just responses. A delayed response from the original
// PDP add must not count as the carousel action on the current cart.
function watchGuestAddon(page, api, before, selected) {
  const code = before?.code;
  if (typeof code !== 'string' || !code.trim()) throw Error('CART_ADDON_GUEST_CART_REQUIRED');
  let first, repeated = false;
  const observe = request => {
    if (request.method() !== 'POST') return;
    const url = new URL(request.url());
    const path = url.origin + url.pathname;
    if (!path.startsWith(api)) return;
    const match = /^carts\/([^/]+)\/entries\/?$/.exec(path.slice(api.length));
    if (!match) return;
    if (first) repeated = true;
    else first = { request, cart: match[1] };
  };
  page.on('request', observe);
  return {
    matches: response => Boolean(first && response.request() === first.request),
    verify() {
      if (!first || repeated || (first.cart !== 'current' && first.cart !== code)) {
        throw Error('CART_ADDON_GUEST_POST_SCOPE_INVALID');
      }
      let payload;
      try { payload = first.request.postDataJSON(); } catch { /* invalid body */ }
      if (!selected || payload?.product?.code !== selected || payload.quantity !== 1) {
        throw Error('CART_ADDON_GUEST_POST_ITEM_MISMATCH');
      }
    },
    stop: () => page.off('request', observe),
  };
}

function verifyGuestAddonCart(before, after) {
  if (!before?.code || after?.code !== before.code) throw Error('CART_ADDON_GUEST_CART_CHANGED');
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

module.exports = { currencies, together, addonSku, guestAddonSection, guestAddonCard, programmeAddonSku,
  watchGuestAddon, verifyGuestAddonCart, verifyAddonLines };
