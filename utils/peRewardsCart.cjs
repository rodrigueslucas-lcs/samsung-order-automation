const { watchAddressReads } = require('./dstAddressContracts.cjs');
const { removePeEntryAndReadBack } = require('./peCartRemovalReadback.cjs');

// SAM-25065 stops at payment. Leave no registered product behind for Plan Canje.
// A SKU alone is not proof of ownership: another test can add the same model.
function ownedEntry(cart, add, sku) {
  const row = Array.isArray(cart?.entries) && cart.entries.length === 1 && cart.entries[0];
  const added = add?.entry;
  if (cart?.type !== 'cartWsDTO' || !cart.code || !cart.guid || cart.paymentInfo ||
      add?.statusCode !== 'success' || add.quantityAdded !== 1 || !sku ||
      !Number.isInteger(added?.entryNumber) || added.entryNumber < 0 ||
      !Number.isFinite(Date.parse(added.addToCartTime)) ||
      [row, added].some(item => item?.quantity !== 1 || item.product?.code !== sku ||
        item.giveAway !== false || item.isServiceEntry !== false ||
        item.entryNumber !== added.entryNumber || item.addToCartTime !== added.addToCartTime)) {
    throw Error('PE_REWARDS_UNPROVEN_CART_PRESERVED');
  }
  return row.entryNumber;
}

async function withPeRewardsCart(page, config, journey) {
  if (config.environment !== 'S2') return journey(async () => {});
  const reads = watchAddressReads(page, config, { market: 'PE', store: 'BASE_STORE' });
  const entries = reads.scope.api + 'carts/current/entries';
  const additions = [];
  let submitted = false;
  const observeRequest = request => {
    if (/\/submitOrder\/?$/.test(new URL(request.url()).pathname)) submitted = true;
  };
  const observeResponse = response => {
    if (response.request().method() === 'POST' && response.url().split('?')[0] === entries && response.ok()) {
      additions.push(response.json().catch(() => null));
    }
  };
  page.on('request', observeRequest);
  page.on('response', observeResponse);
  let original;
  try {
    await journey(async () => {
      const cart = await reads.read('cart');
      if (additions.length !== 1 || original) throw Error('PE_REWARDS_UNPROVEN_ADD_PRESERVED');
      const add = await additions[0];
      ownedEntry(cart, add, config.sku);
      original = { code: cart.code, guid: cart.guid, add };
    });

    // Only clean up after all three Rewards checks passed. Preserve the failure
    // screen and cart for diagnosis if the journey stops earlier.
    const readCart = () => reads.read('cart');
    const current = await readCart();
    if (!original || submitted || additions.length !== 1 ||
        original.code !== current.code || original.guid !== current.guid) {
      throw Error('PE_REWARDS_CHANGED_CART_PRESERVED');
    }
    const entryNumber = ownedEntry(current, original.add, config.sku);
    await removePeEntryAndReadBack({
      entryNumber, readCart, pause: ms => page.waitForTimeout(ms),
      remove: () => page.context().request.delete(entries + '/' + entryNumber, {
        headers: { origin: reads.scope.root.origin, referer: config.cartUrl.href },
        maxRedirects: 0, timeout: 15000, failOnStatusCode: false,
      }),
      removed: cart => cart.type === 'cartWsDTO' && Array.isArray(cart.entries) && cart.entries.length === 0,
    });
  } finally {
    page.off('request', observeRequest);
    page.off('response', observeResponse);
    reads.stop();
  }
}

module.exports = { withPeRewardsCart };
