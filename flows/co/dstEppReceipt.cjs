const attempts = require('../../utils/eppOrderAttempt.cjs');
const { assertReceiptRun } = require('../../utils/dstEppReceipt.cjs');
const scope = 'co_epp_agre';

function requireCoReceipt(info, config, id, env = process.env, journal = attempts) {
  assertReceiptRun(info, config, id, env);
  if (!['SAM-24928', 'SAM-24948', 'SAM-24949', 'SAM-24955', 'SAM-24957', 'SAM-24959'].includes(id) || config.program !== scope ||
      (config.apiSite && config.apiSite !== scope) || !/^[A-Z0-9-]+$/.test(config.sku || '') ||
      config.pdpUrl?.href !== config.rootUrl.href + 'p/' + config.sku) {
    throw Error('CO_EPP_RECEIPT_PRODUCT_REQUIRED');
  }
  if (journal.confirmedEppOrderForRun(config, env.EPP_RUN_ID) ||
      ['card', 'cash'].some(kind => journal.pendingEppOrderAttempt(config, kind))) {
    throw Error('CO_EPP_RECEIPT_EXISTING_OR_PENDING_ATTEMPT');
  }
}

function assertEmptyCart(cart) {
  if (!Array.isArray(cart?.entries) || cart.entries.length !== 0 || cart.totalUnitCount !== 0) {
    throw Error('BLOCKED: CO EPP requires a proven empty cart. Existing entries preserved.');
  }
}

function confirmedCoReceipt(config, runId, journal = attempts) {
  const record = journal.confirmedEppOrderForRun(config, runId);
  if (record?.market !== 'CO' || record.environment !== 'S2' || record.kind !== 'card' ||
      record.status !== 'CONFIRMED' || record.runId !== runId || !/^CO\d{6}-\d{8}(?:_\d+)?$/.test(record.orderCode)) {
    throw Error('CO_EPP_RECEIPT_CURRENT_ORDER_REQUIRED_NO_RETRY');
  }
  return record.orderCode;
}

module.exports = { requireCoReceipt, assertEmptyCart, confirmedCoReceipt };
