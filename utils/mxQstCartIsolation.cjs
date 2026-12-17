const { resolveMxStorefrontScope } = require('./mxStorefrontScope.cjs');

const restoredSku = 'SM-F741BAKJLTM';

function plainItem(item, number, sku) {
  return item?.entryNumber === number && item.product?.code === sku &&
    item.quantity === 1 && item.giveAway === false && item.isServiceEntry === false &&
    !item.serviceEntry && !item.isHideForDisplay && !item.isTradeInGiftFreeEntry &&
    !item.selectedAddedServices?.length && !item.selectedDeliveryServices?.length;
}

// MX #42. Only remove the extra row returned by CREATE itself, never an
// arbitrary second item observed on the page after an add.
function restoredEntry(events, sku) {
  if (!sku || sku === restoredSku) return null;
  const writes = events.filter(event => event.kind !== 'read');
  if (writes.length !== 2 || writes[0].kind !== 'create' || writes[1].kind !== 'add') return null;
  const before = events[events.indexOf(writes[0]) - 1]?.body;
  const created = writes[0].body;
  const added = writes[1].body;
  const current = events.at(-1)?.body;
  const owner = before?.user?.uid;
  if (!owner || /anonymous/i.test(owner) || created?.user?.uid !== owner || current?.user?.uid !== owner ||
      !before.code || before.code === created.code || !created.code || created.code !== current.code ||
      before.entries?.length !== 0 || created.entries?.length !== 1 || current.entries?.length !== 2 ||
      !plainItem(created.entries[0], 0, restoredSku) || !plainItem(current.entries[0], 0, restoredSku) ||
      !plainItem(current.entries[1], 1, sku) || added?.statusCode !== 'success' ||
      added.quantityAdded !== 1 || added.entry?.entryNumber !== 1 || added.entry.product?.code !== sku) return null;
  return { entryNumber: 0, sku: restoredSku };
}

function watchCartCreation(page, config) {
  const { apiOrigin, cartPath, url } = resolveMxStorefrontScope(config.cartUrl);
  if (config.environment !== 'S2' || url.hostname !== 'stg2.shop.samsung.com') return;
  const events = [];
  function observe(response) {
    const target = new URL(response.url());
    if (target.origin !== apiOrigin) return;
    const method = response.request().method();
    const path = target.pathname;
    let kind;
    if (method === 'GET' && path === cartPath) kind = 'read';
    else if (method === 'POST' && path === cartPath.replace(/\/current$/, '')) kind = 'create';
    else if (method === 'POST' && path === cartPath + '/entries') kind = 'add';
    else return;
    const event = { kind };
    events.push(event);
    if (response.status() === (kind === 'create' ? 201 : 200)) {
      event.ready = response.json().then(body => { event.body = body; }, () => {});
    }
  }
  page.on('response', observe);
  return {
    stop() { page.off('response', observe); },
    async target() {
      if (!events.some(e => e.kind === 'create')) return null;
      const relevant = events.slice();
      let timer;
      try {
        await Promise.race([Promise.all(relevant.map(e => e.ready)),
          new Promise(resolve => { timer = setTimeout(resolve, 5000); })]);
        return events.length === relevant.length ? restoredEntry(relevant, config.sku) : null;
      } finally { clearTimeout(timer); }
    }
  };
}

module.exports = { restoredEntry, watchCartCreation };
