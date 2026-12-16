const { expect } = require('@playwright/test');

function addressScope(config, entry) {
  const market = entry.market.toLowerCase();
  const host = { S1: 'stg.shop.samsung.com', S2: 'stg2.shop.samsung.com' }[config.environment];
  const root = new URL(entry.store === 'EPP' ? config.rootUrl : config.baseUrl);
  const site = entry.store === 'EPP' ? config.apiSite || config.program : market;
  const prefix = entry.store === 'EPP' ? `/${market}/multistore/${site}/${site}/` : `/${market}/`;
  if (!['MX','PE','CO','CL'].includes(entry.market) || !['BASE_STORE','EPP'].includes(entry.store) ||
      !host || root.origin !== `https://${host}` || root.pathname !== prefix || !/^[a-z0-9_]+$/.test(site)) throw Error('DST_ADDRESS_SCOPE_INVALID');
  return { root, site, api: `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/${site}/users/current/` };
}

// Reuse a GET actually made by this browser's native storefront, including its
// own identity headers. Never construct credentials or copy another market's
// request. DTOs stay local; assertions and reports use only boolean contracts.
function watchAddressReads(page, config, entry) {
  const scope = addressScope(config, entry), requests = new Map();
  const routes = { addresses: scope.api + 'addresses', cart: scope.api + 'carts/current' };
  const listener = request => {
    if (request.method() !== 'GET') return;
    const url = new URL(request.url());
    for (const [key, target] of Object.entries(routes)) if (url.origin + url.pathname === target) requests.set(key, request);
  };
  page.on('request', listener);
  return {
    scope,
    addressRequest() {
      const request = requests.get('addresses');
      if (!request) throw Error('DST_NATIVE_ADDRESS_REQUEST_REQUIRED');
      return request;
    },
    async read(key) {
      if (!Object.hasOwn(routes, key)) throw Error('DST_ADDRESS_READ_KIND_INVALID');
      await expect.poll(() => requests.has(key), { timeout: 30000, message: 'Native scoped address/cart GET required' }).toBe(true);
      const request = requests.get(key);
      const fetchRead = async () => {
        try { return await page.context().request.fetch(request, { method: 'GET', maxRedirects: 0, failOnStatusCode: false, timeout: 30000 }); }
        catch { throw Error('DST_ADDRESS_NATIVE_READ_TRANSPORT_FAILED'); }
      };
      let response = await fetchRead();
      // CO #29 and CL #25 had isolated stale reads during checkout updates.
      // Repeat the identical read once, never the action that preceded it.
      if (response.status() === 400 && config.environment === 'S2' &&
          entry.store === 'BASE_STORE' && entry.suite === 'QST' && response.url() === request.url()) {
        const expected = entry.market === 'CO' && entry.id === 'SAM-24910' && key === 'cart'
          ? 'JaloObjectNoLongerValidError'
          : entry.market === 'CL' && entry.id === 'SAM-24813' && key === 'addresses' ? 'NullPointerError' : null;
        if (expected) {
          const { errors } = await response.json().catch(() => null) || {};
          if (Array.isArray(errors) && errors.length === 1 && errors[0]?.type === expected &&
              errors[0].message === 'The application has encountered an error') {
            console.warn(`[QST] ${entry.id} GET ${key} returned 400 ${expected}. Rechecking once.`);
            await new Promise(resolve => setTimeout(resolve, 600));
            response = await fetchRead();
          }
        }
      }
      if (response.status() !== 200) throw Error('DST_ADDRESS_NATIVE_READ_REJECTED');
      const target = new URL(response.url());
      if (target.origin + target.pathname !== routes[key]) throw Error('DST_ADDRESS_NATIVE_READ_REDIRECTED');
      try { return await response.json(); }
      catch { throw Error('DST_ADDRESS_NATIVE_READ_PAYLOAD_INVALID'); }
    },
    stop() { page.off('request', listener); },
  };
}

function addresses(payload) {
  const rows = Array.isArray(payload) ? payload : payload?.addresses;
  if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== 'string' || !row.id.trim())) throw Error('DST_ADDRESS_LIST_CONTRACT_INVALID');
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw Error('DST_ADDRESS_IDS_AMBIGUOUS');
  return rows;
}
function normalized(value) { return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function addressParts(address) {
  // CO's native address list includes valid one-line street records. Line 2
  // is optional in that DTO; it is not a missing selected-address proof.
  if (!address || typeof address.line1 !== 'string' || !normalized(address.line1)) throw Error('DST_ADDRESS_STREET_READBACK_REQUIRED');
  return [address.line1, address.line2].map(normalized).filter(Boolean);
}
function sameAddress(left, right) {
  return JSON.stringify(addressParts(left)) === JSON.stringify(addressParts(right));
}
function verifyCartDestination(cart, expected) {
  const actual = cart?.deliveryAddress;
  if (!actual || !sameAddress(actual, expected) || expected.id && actual.id !== expected.id) throw Error('DST_CHECKOUT_DESTINATION_NOT_PERSISTED');
  // The observed PE DTO selects its shipping mode per deliveryOrderGroup;
  // it has no legacy cart.deliveryMode. Every selected group must prove Home,
  // and an available legacy value must not contradict those groups.
  const groups = cart.deliveryOrderGroups;
  if (groups !== undefined && !Array.isArray(groups)) throw Error('DST_HOME_DELIVERY_NOT_PROVEN');
  const modes = groups?.length ? groups.map(group => group.deliveryMode) : [cart.deliveryMode];
  if (groups?.length && cart.deliveryMode) modes.push(cart.deliveryMode);
  if (cart.pickupStore || cart.pickupItemsQuantity !== undefined && cart.pickupItemsQuantity !== 0 ||
      !modes.length || modes.some(mode => !mode?.code || mode.pickup === true || /pick.?up|collect|recoge|retiro|retirada/i.test(mode.code))) throw Error('DST_HOME_DELIVERY_NOT_PROVEN');
  return true;
}
function matchOwnedAddresses(before, after, signatures) {
  const old = new Set(addresses(before).map(row => row.id));
  const rows = addresses(after);
  const matches = signatures.map(signature => rows.filter(row => !old.has(row.id) && sameAddress(row, signature)));
  if (matches.some(found => found.length !== 1) || new Set(matches.map(found => found[0].id)).size !== signatures.length) throw Error('DST_DUAL_ADDRESS_PERSISTENCE_NOT_PROVEN');
  return matches.map(found => found[0]);
}
function requireProfileWrite(env = process.env) {
  if (env.ALLOW_PROFILE_WRITE !== '1') throw Error('DST_PROFILE_WRITE_AUTHORIZATION_REQUIRED');
}

module.exports = { addressScope, watchAddressReads, addresses, normalized, addressParts, sameAddress, verifyCartDestination, matchOwnedAddresses, requireProfileWrite };
