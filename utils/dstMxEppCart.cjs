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
  let addition, extraDelete = null;
  async function readCart() {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.request().method() === 'GET' && path(r.request()) === current, { timeout: 60000 }),
      page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' }),
    ]);
    if (response.status() !== 200) throw Error('DST_MX_EPP_CART_READ_REQUIRED');
    const model = await response.json();
    const { entries } = model;
    if (!Array.isArray(entries)) throw Error('DST_MX_EPP_CART_READ_REQUIRED');
    return model;
  }
  const inspect = async () => (await readCart()).entries;
  return {
    readCart,
    confirmAddition(before, sku, kind) {
      if (owned === null || deleted || addition || !before.code || !sku || sku === config.sku ||
          !['cart-care','cart-addons'].includes(kind) || before.entries.length !== 1 ||
          ownedLine(before.entries, config.sku) !== owned || before.entries[0].quantity !== 1) {
        throw Error('DST_MX_EPP_ADDITION_NOT_OWNED');
      }
      addition = { code: before.code, sku, kind };
    },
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
      if (req.method() !== 'DELETE') return false;
      if (extraDelete !== null && path(req) === current + '/entries/' + extraDelete) {
        extraDelete = null;
        return true;
      }
      if (owned === null || deleted || path(req) !== current + '/entries/' + owned) return false;
      deleted = true;
      return true;
    },
    async restore() {
      if (owned === null) return;
      const model = await readCart();
      let rows = model.entries;
      if (addition) {
        const extra = rows.find(e => e.product?.code === addition.sku);
        const main = rows.find(e => e.product?.code === config.sku);
        const care = addition.kind === 'cart-care';
        if (model.code !== addition.code || rows.length !== 2 || main?.quantity !== 1 ||
            main.entryNumber !== owned || main.isServiceEntry || extra?.quantity !== 1 ||
            extra.giveAway || !Number.isInteger(extra.entryNumber) || extra.entryNumber < 0 ||
            extra.entryNumber === owned || Boolean(extra.isServiceEntry) !== care ||
            extra.totalPrice?.currencyIso !== 'MXN' ||
            (care && (main.selectedAddedServices?.length !== 1 ||
              main.selectedAddedServices[0].serviceProduct?.code !== addition.sku)) ||
            (!care && !(extra.totalPrice.value > 0))) {
          throw Error('DST_MX_EPP_CART_OWNERSHIP_CHANGED');
        }
        // A linked plan is removed with its parent. Only a separately purchased
        // product may receive a second, single-use DELETE on its exact line.
        if (!care) extraDelete = extra.entryNumber;
        rows = [main];
      }
      const line = ownedLine(rows, config.sku);
      if (line === null && deleted) return;
      if (line !== owned || deleted) throw Error('DST_MX_EPP_CART_RECONCILIATION_REQUIRED');
      // The last hover survives navigation. Keep it away from the header's
      // flyout as the cart reloads, so the native Remove button stays reachable.
      const viewport = page.viewportSize();
      if (viewport) await page.mouse.move(1, viewport.height - 2);
      await cart.clearMxCartAndConfirmEmpty();
      if (!deleted || (await inspect()).length) throw Error('DST_MX_EPP_CART_RECONCILIATION_REQUIRED');
    },
  };
}

module.exports = { ownedLine, mxCartScope };
