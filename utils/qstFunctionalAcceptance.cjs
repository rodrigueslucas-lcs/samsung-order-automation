const markets = new Set(['MX', 'PE', 'CO', 'CL']);

// Business acceptance only. Raw runner/payment outcomes remain separate evidence.
function rewardsOrderCreation(proof) {
  const { market, amount, redemption, baseline, submission, order, expectedEntries } = proof;
  if (!markets.has(market) || !Number.isSafeInteger(amount) || amount <= 0 ||
      !redemption || !['balanceBefore', 'balanceAfter', 'remainingBefore', 'remainingAfter']
        .every(key => Number.isSafeInteger(redemption[key])) ||
      redemption.balanceBefore - redemption.balanceAfter !== amount ||
      redemption.remainingBefore <= redemption.remainingAfter || redemption.remainingAfter <= 0) {
    throw Error('REWARDS_APPLICATION_NOT_PROVEN');
  }
  const submitted = Date.parse(submission?.at), created = Date.parse(order?.created);
  const before = Date.parse(baseline?.at), observed = Date.parse(order?.observedAt);
  if (!order || !new RegExp(`^${market}\\d{6}-\\d{8}(?:_\\d+)?$`).test(order.code || '') ||
      order.authenticatedOrderReadback !== true || !Array.isArray(baseline?.orderCodes) ||
      baseline.orderCodes.includes(order.code) || ![submitted, created, before, observed].every(Number.isFinite) ||
      before > submitted || created < submitted || observed < created) {
    throw Error('POST_SUBMISSION_ORDER_CREATION_NOT_PROVEN');
  }
  const validEntries = list => Array.isArray(list) && list.length > 0 && list.every(row =>
    row && typeof row.sku === 'string' && row.sku && Number.isSafeInteger(row.quantity) && row.quantity > 0);
  const entries = list => JSON.stringify(list.map(row => ({ sku: row.sku, quantity: row.quantity }))
    .sort((a, b) => a.sku.localeCompare(b.sku)));
  if (!validEntries(expectedEntries) || !validEntries(order.entries) || entries(order.entries) !== entries(expectedEntries) ||
      order.total !== redemption.remainingAfter) throw Error('REWARDS_ORDER_CONTENT_NOT_PROVEN');
  if (proof.financialAcceptanceRequired === true && proof.financialAcceptanceProven !== true) {
    throw Error('OFFICIAL_FINANCIAL_ACCEPTANCE_NOT_PROVEN');
  }
  return { status: 'PASS', orderCode: order.code,
    financialAcceptanceRequired: proof.financialAcceptanceRequired === true };
}

function alternativeOrigin({ officialAlternatives, observedOrigin, requiredChecks, checks }) {
  if (!Array.isArray(officialAlternatives) || !officialAlternatives.length ||
      !officialAlternatives.includes(observedOrigin)) throw Error('OFFICIAL_ORIGIN_NOT_PROVEN');
  if (!Array.isArray(requiredChecks) || !requiredChecks.length ||
      !requiredChecks.every(key => typeof key === 'string' && checks?.[key] === true)) {
    throw Error('OFFICIAL_RESULT_CHECKS_NOT_PROVEN');
  }
  return { status: 'PASS', origin: observedOrigin };
}

module.exports = { rewardsOrderCreation, alternativeOrigin };
