const attempts = require('../../utils/eppOrderAttempt.cjs');
const { assertReceiptRun } = require('../../utils/dstEppReceipt.cjs');
const { matchesCartUnits } = require('../../utils/dstEppCartCount.cjs');
const scope = 'co_epp_agre';

function requireCoReceipt(info, config, id, env = process.env, journal = attempts) {
  assertReceiptRun(info, config, id, env);
  if (!['SAM-24928', 'SAM-24948', 'SAM-24949', 'SAM-24954', 'SAM-24955', 'SAM-24957', 'SAM-24959', 'SAM-24956', 'SAM-24958'].includes(id) || config.program !== scope ||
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
  if (!matchesCartUnits(cart, 0)) {
    throw Error('BLOCKED: CO EPP requires a proven empty cart. Existing entries preserved.');
  }
}

function confirmedCoReceipt(config, runId, journal = attempts, started) {
  const record = journal.confirmedEppOrderForRun(config, runId);
  if (record?.market !== 'CO' || record.environment !== 'S2' || record.kind !== 'card' ||
      record.status !== 'CONFIRMED' || record.runId !== runId || !/^CO\d{6}-\d{8}(?:_\d+)?$/.test(record.orderCode) ||
      (started !== undefined && !(Date.parse(record.at) >= started))) {
    throw Error('CO_EPP_RECEIPT_CURRENT_ORDER_REQUIRED_NO_RETRY');
  }
  return record.orderCode;
}

function confirmedDebitReceipt(config, info, runId, started, journal = attempts) {
  const proofs = info.attachments.filter(item => item.name === 'CO EPP provider payment type');
  const expected = JSON.stringify({ paymentType: 'debit_card', providerQuote: true });
  if (!Number.isFinite(started) || !runId || proofs.length !== 1 || proofs[0].contentType !== 'application/json' ||
      proofs[0].body?.toString() !== expected) throw Error('CO_EPP_DEBIT_PROOF_MISSING_NO_RETRY');
  return confirmedCoReceipt(config, runId, journal, started);
}

module.exports = { requireCoReceipt, assertEmptyCart, confirmedCoReceipt, confirmedDebitReceipt };
