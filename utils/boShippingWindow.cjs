const s2 = 'https://backoffice.cnmzsgcaar-samsunge12-s2-public.model-t.cc.commerce.ondemand.com/backoffice/';

// The Zephyr step suggests when to check. It defines no shipping SLA.
function statusWindow(orderCode, submitted, confirmed) {
  if (!Number.isSafeInteger(submitted) || !Number.isSafeInteger(confirmed) || submitted > confirmed)
    throw Error('ORDER_PROCESS_TIMESTAMPS_REQUIRED_NO_RETRY');
  return { orderCode, from: confirmed + 300000, until: submitted + 600000 };
}

async function verifyShipping({ orderCode, from, until }, read, observe, {
  now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), advance,
} = {}) {
  const delay = from - now();
  if (!advance && delay > 0) await wait(delay);
  // Read the same order after each job. Otherwise space out the scheduled
  // lookups and allow a follow-up when the scheduler runs late.
  let scheduledChecks = 0;
  while (scheduledChecks < 3) {
    const status = await read(orderCode);
    const at = now();
    const last = status.trim().replace(/_/g, ' ').toLowerCase();
    await observe({ orderCode, status, at, from, until });
    if (last === 'shipping requested') return status;
    if (advance && await advance(orderCode, last)) continue;
    scheduledChecks++;
    if (scheduledChecks < 3) {
      const next = at < from ? from : at < until ? until : at + 300000;
      await wait(Math.max(0, next - now()));
    }
  }
  throw Error('ORDER_PROCESS_SHIPPING_REQUESTED_NOT_OBSERVED_NO_RETRY');
}

module.exports = { s2, statusWindow, verifyShipping };
