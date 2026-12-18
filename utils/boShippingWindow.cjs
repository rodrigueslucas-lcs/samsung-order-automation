const s2 = 'https://backoffice.cnmzsgcaar-samsunge12-s2-public.model-t.cc.commerce.ondemand.com/backoffice/';

// Creation lies between submission and visible confirmation. Intersect the
// two windows so every accepted reading is 5–10 minutes after creation.
function statusWindow(orderCode, submitted, confirmed) {
  if (!Number.isSafeInteger(submitted) || !Number.isSafeInteger(confirmed) || submitted > confirmed)
    throw Error('ORDER_PROCESS_TIMESTAMPS_REQUIRED_NO_RETRY');
  return { orderCode, from: confirmed + 300000, until: submitted + 600000 };
}

async function verifyShipping({ orderCode, from, until }, read, observe, {
  now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  if (from > until) throw Error('ORDER_PROCESS_WINDOW_MISSED_NO_RETRY');
  let last;
  while (now() <= until) {
    const delay = from - now();
    if (delay > 0) {
      await wait(delay);
      continue;
    }
    const status = await read(orderCode);
    const at = now();
    if (at < from || at > until) throw Error('ORDER_PROCESS_WINDOW_MISSED_NO_RETRY');
    last = status.trim().replace(/_/g, ' ').toLowerCase();
    await observe({ orderCode, status, at, from, until });
    if (last === 'shipping requested') return status;
    if (until - at < 60000) break;
    await wait(30000);
  }
  if (!last) throw Error('ORDER_PROCESS_WINDOW_MISSED_NO_RETRY');
  throw Error('ORDER_PROCESS_SHIPPING_REQUESTED_NOT_OBSERVED_NO_RETRY');
}

module.exports = { s2, statusWindow, verifyShipping };
