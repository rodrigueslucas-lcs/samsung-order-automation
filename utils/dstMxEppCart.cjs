const { resolveMxStorefrontScope } = require('./mxStorefrontScope.cjs');

function ownedLine(entries, sku) {
  if (!Array.isArray(entries)) throw Error('DST_MX_EPP_CART_READ_REQUIRED');
  if (!entries.length) return null;
  const paid = entries.filter(e => !e.giveAway);
  const line = paid[0];
  if (!sku || paid.length !== 1 || line.product?.code !== sku || line.serviceEntry ||
      !Number.isInteger(line.entryNumber) || line.entryNumber < 0 ||
      ![1, 2].includes(line.quantity) || !(line.totalPrice?.value > 0) ||
      entries.some(e => e !== line && (e.giveAway !== true || e.totalPrice?.value !== 0 ||
        !e.product?.code || e.entryNumber === line.entryNumber || e.quantity !== line.quantity))) {
    throw Error('DST_MX_EPP_CART_OWNERSHIP_CHANGED');
  }
  return line.entryNumber;
}

// Scope all mutations to one empty programme cart. The Page Object's normal
// "clear all" helper is never allowed to delete a second row or retry a DELETE.
function mxCartScope(page, config) {
  const { apiOrigin, cartPath } = resolveMxStorefrontScope(config.cartUrl, config);
  const current = apiOrigin + cartPath;
  const path = req => req.url().split('?')[0];
  let started = false, added = false, deleted = false, owned = null, cart;
  const onAdd = response => {
    if (response.ok() && response.request().method() === 'POST' &&
        path(response.request()) === current + '/entries') added = true;
  };
  async function inspect() {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'GET' && path(r.request()) === current, { timeout: 60000 }),
      page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' }),
    ]);
    if (response.status() !== 200) throw Error('DST_MX_EPP_CART_READ_REQUIRED');
    const { entries } = await response.json();
    if (!Array.isArray(entries)) throw Error('DST_MX_EPP_CART_READ_REQUIRED');
    return entries;
  }
  return {
    async existingSummary({ allowEmpty = false } = {}) {
      const entries = await inspect();
      if (allowEmpty && entries.length === 0) return null;
      if (entries.length !== 1 || !config.sku || entries[0]?.product?.code !== config.sku ||
          entries[0]?.quantity !== 1 || entries[0]?.totalPrice?.currencyIso !== 'MXN') {
        throw Error('BLOCKED: DST_MX_EPP_SINGLE_APPROVED_PRODUCT_REQUIRED');
      }
      ownedLine(entries, config.sku);
      return {sku:config.sku, quantity:1};
    },
    async add(create) {
      if (started) throw Error('DST_MX_EPP_SINGLE_ADD_REQUIRED');
      started = true;
      if ((await inspect()).length) throw Error('BLOCKED: DST_MX_EPP_NONEMPTY_CART_PRESERVED');
      page.on('response', onAdd);
      try { cart = await create(); } finally { page.off('response', onAdd); }
      if (!added) throw Error('DST_MX_EPP_ADD_NOT_CONFIRMED');
      owned = ownedLine(await inspect(), config.sku);
      if (owned === null) throw Error('DST_MX_EPP_ENTRY_NOT_PERSISTED');
      return cart;
    },
    allowDelete(req) {
      if (owned === null || deleted || path(req) !== current + '/entries/' + owned) return false;
      deleted = true;
      return true;
    },
    async restore() {
      if (owned === null) return;
      const line = ownedLine(await inspect(), config.sku);
      if (line === null && deleted) return;
      if (line !== owned || deleted) throw Error('DST_MX_EPP_CART_RECONCILIATION_REQUIRED');
      await cart.clearMxCartAndConfirmEmpty();
      if (!deleted || (await inspect()).length) throw Error('DST_MX_EPP_CART_RECONCILIATION_REQUIRED');
    },
  };
}

module.exports = { ownedLine, mxCartScope };
