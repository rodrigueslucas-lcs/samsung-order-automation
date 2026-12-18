const { assertReceiptRun, isReceipt } = require('./dstEppReceipt.cjs');

const { s2, statusWindow, verifyShipping } = require('./boShippingWindow.cjs');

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
  return statusWindow(record.orderCode, submitted, confirmed);
}

module.exports = { requireOrderProcess, shippingWindow, verifyShipping };
