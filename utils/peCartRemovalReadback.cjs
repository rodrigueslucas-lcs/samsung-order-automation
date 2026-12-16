// A BOGO gift can share the source SKU and has no independent Remove action.
// Deleting the source can reindex other paid rows into the removed index.
function peRemovalTarget(cart) {
  const paid = entries => entries.filter(entry => entry.giveAway !== true);
  const entries = paid(cart.entries);
  if (!entries.length) throw Error('PE setup found orphan promotional gifts. No DELETE issued.');
  const entryNumber = Math.max(...entries.map(entry => entry.entryNumber));
  if (entries.length === cart.entries.length) return { entryNumber };
  const identity = entry => {
    if (!entry.product?.code || !Number.isInteger(entry.quantity) || entry.quantity < 1)
      throw Error('PE promotional cart identity unproven.');
    return JSON.stringify([entry.product.code, entry.quantity]);
  };
  const remaining = entries.filter(entry => entry.entryNumber !== entryNumber).map(identity).sort();
  if (remaining.length !== entries.length - 1) throw Error('PE setup duplicate source index.');
  identity(entries.find(entry => entry.entryNumber === entryNumber));
  return { entryNumber, removed: next => {
    if (!remaining.length) return !next.entries.length;
    return JSON.stringify(paid(next.entries).map(identity).sort()) === JSON.stringify(remaining);
  }};
}
async function removePeEntryAndReadBack({ remove, readCart, entryNumber, removed, pause, attempts = 10 }) {
  let response;
  try { response = await remove(); } catch (error) {
    if (!/apiRequestContext\.delete: Timeout \d+ms exceeded/i.test(String(error?.message || error))) throw error;
    // The server may have completed the DELETE despite the client timeout.
    // Read only; a second DELETE could remove a reindexed remaining item.
  }
  if (response && !response.ok()) throw new Error(`PE setup cart removal returned HTTP ${response.status()}.`);
  for (let poll = 0; poll < attempts; poll++) {
    const cart = await readCart();
    if (removed ? removed(cart) : !cart.entries.some(entry => entry.entryNumber === entryNumber)) return cart;
    if (poll + 1 < attempts) await pause(500);
  }
  throw new Error(response
    ? 'PE setup cart removal was acknowledged but did not persist; no mutation was retried.'
    : 'PE setup cart removal timed out and did not persist; no mutation was retried.');
}

module.exports = { removePeEntryAndReadBack, peRemovalTarget };
