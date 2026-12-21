const { assertPickup, storeName, pickupName, verifySummary } = require('./dstCoEppPickup.cjs');

function cartPath(request, action = '') {
  const url = new URL(request.url());
  if (url.origin !== 'https://s2-smb-api-cdn.ecom-stg.samsung.com' ||
      request.method() !== (action ? 'POST' : 'GET')) return null;
  const match = url.pathname.match(/^(\/tokocommercewebservices\/v2\/co\/users\/(?:anonymous|current)\/carts\/[A-Za-z0-9_-]+)(\/.*)?$/);
  return match && (match[2] || '') === action ? match[1] : null;
}

function assertPersisted(cart, sku, previous) {
  const code = assertPickup(cart, sku, previous?.code);
  const total = cart.totalPrice.value;
  if (previous && previous.total !== total) throw Error('CO_GUEST_PICKUP_TOTAL_CHANGED');
  const groups = [cart, ...cart.entries, ...(cart.deliveryOrderGroups || []), ...(cart.pickupOrderGroups || [])];
  for (const group of groups) {
    for (const store of [group.pickupStore, group.deliveryPointOfService]) {
      if (store?.name && !storeName.test(store.displayName || store.name)) throw Error('CO_GUEST_PICKUP_STORE_MISMATCH');
    }
  }
  return { code, total };
}

function nativeModes(payload) {
  const groups = payload?.deliveryGroups;
  if (!Array.isArray(groups) || !groups.length || !groups.every(g => Array.isArray(g?.deliveryModes) && g.deliveryModes.length)) return null;
  const modes = groups.flatMap(g => g.deliveryModes);
  if (!modes.every(m => typeof m?.clickAndCollect === 'boolean' && /^co-/i.test(m.code))) return null;
  return { count: modes.length, pickup: modes.filter(m => m.clickAndCollect).length };
}

async function singleModeTabs(delivery) {
  // CO S2 with one home option renders a composite label and a separate
  // selected, hidden Entrega tab. Neither element alone proves the mode.
  const tabs = delivery.locator('[role="tab"]');
  const visible = tabs.filter({ visible: true });
  const selected = delivery.locator('[role="tab"][aria-selected="true"]')
    .filter({ visible: false, hasText: /^\s*Entrega\s*$/i });
  return {
    total: await tabs.count(),
    selectedHome: await selected.count(),
    visibleHome: await visible.count() === 1 && await visible.getAttribute('aria-selected') === null &&
      /\bEntrega\b/i.test(await visible.innerText()),
  };
}

function homeOnly(state) {
  const tabs = state.singleModeTabs;
  const composite = state.homeTab === 0 && state.homeModes === 1 && state.native?.count === 1 &&
    tabs?.total === 2 && tabs.selectedHome === 1 && tabs.visibleHome === true;
  return (state.homeTab === 1 || composite) && state.homeModes > 0 && state.pickupTabs === 0 &&
    state.pickupControls === 0 && state.alertsOrProgress === 0 &&
    state.native?.count > 0 && state.native.pickup === 0;
}

module.exports = { cartPath, assertPersisted, nativeModes, singleModeTabs, homeOnly, pickupName, storeName, verifySummary };
