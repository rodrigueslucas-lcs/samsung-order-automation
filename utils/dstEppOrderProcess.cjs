const { assertReceiptRun, isReceipt } = require('./dstEppReceipt.cjs');

// EPP requires an explicit BackOffice mapping. Never infer it from a Base Store
// session, or send credentials to an arbitrary BACKOFFICE_URL override.
const s2 = 'https://backoffice.cnmzsgcaar-samsunge12-s2-public.model-t.cc.commerce.ondemand.com/backoffice/';

function requireOrderProcess(info, cfg, id, env = process.env) {
  assertReceiptRun(info, cfg, id, env);
  if (!isReceipt({ id, market: cfg.market, store: 'EPP', kind: 'order-process' }) ||
      env.BACKOFFICE_ENV !== 's2' || env.EPP_BACKOFFICE_URL !== s2 ||
      (env.BACKOFFICE_URL && env.BACKOFFICE_URL !== s2)) {
    throw Error('BLOCKED: DST_EPP_ORDER_PROCESS_S2_BACKOFFICE_MAPPING_REQUIRED');
  }
  return s2;
}

function shippingWindow(record, market, runId, started, confirmed) {
  const submitted = Date.parse(record?.at);
  if (!runId || record?.runId !== runId || record.market !== market || record.environment !== 'S2' ||
      record.kind !== 'card' || record.status !== 'CONFIRMED' ||
      !/^(CL|CO|PE|MX)\d{6}-\d{8}(?:_\d+)?$/.test(record.orderCode) || !record.orderCode.startsWith(market) ||
      !(started <= submitted && submitted <= confirmed)) {
    throw Error('DST_EPP_ORDER_PROCESS_CURRENT_CONFIRMATION_REQUIRED_NO_RETRY');
  }
  // Creation lies between submission and visible confirmation. Intersect the
  // two windows so every accepted reading is 5–10 minutes after creation.
  return { orderCode: record.orderCode, from: confirmed + 300000, until: submitted + 600000 };
}

async function verifyShipping({ orderCode, from, until }, read, observe, {
  now = Date.now, wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  if (from > until) throw Error('DST_EPP_ORDER_PROCESS_WINDOW_MISSED_NO_RETRY');
  let last;
  while (now() <= until) {
    const delay = from - now();
    if (delay > 0) {
      await wait(delay);
      continue;
    }
    const status = await read(orderCode);
    const at = now();
    if (at < from || at > until) throw Error('DST_EPP_ORDER_PROCESS_WINDOW_MISSED_NO_RETRY');
    last = status.trim().replace(/_/g, ' ').toLowerCase();
    await observe({ orderCode, status, at, from, until });
    if (last === 'shipping requested') return status;
    if (until - at < 60000) break;
    await wait(30000);
  }
  if (!last) throw Error('DST_EPP_ORDER_PROCESS_WINDOW_MISSED_NO_RETRY');
  throw Error('DST_EPP_ORDER_PROCESS_SHIPPING_REQUESTED_NOT_OBSERVED_NO_RETRY');
}

module.exports = { requireOrderProcess, shippingWindow, verifyShipping };
