const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rewardsOrderCreation, alternativeOrigin } = require('../../utils/qstFunctionalAcceptance.cjs');

function reward(market) {
  return { market, amount: 50,
    redemption: { balanceBefore: 500, balanceAfter: 450, remainingBefore: 150, remainingAfter: 100 },
    baseline: { at: '2026-12-11T01:00:00Z', orderCodes: [] },
    submission: { at: '2026-12-11T01:00:01Z' },
    order: { code: `${market}261211-12345678_7`, created: '2026-12-11T01:00:02Z', observedAt: '2026-12-11T01:00:03Z',
      authenticatedOrderReadback: true, status: 'TEMPORARY', total: 100, entries: [{ sku: 'FIXTURE', quantity: 1 }] },
    expectedEntries: [{ sku: 'FIXTURE', quantity: 1 }], uppHttpStatus: 502 };
}
for (const market of ['MX', 'PE', 'CO', 'CL']) test(`${market} Rewards accepts actual post-submit order independently of UPP/status`, () => {
  assert.equal(rewardsOrderCreation(reward(market)).status, 'PASS');
});
for (const [name, edit, signature] of [
  ['existing preliminary identifier', p => p.baseline.orderCodes.push(p.order.code), /CREATION_NOT_PROVEN/],
  ['order generated before checkout submission', p => p.order.created = p.baseline.at, /CREATION_NOT_PROVEN/],
  ['reference without authenticated orders readback', p => p.order.authenticatedOrderReadback = false, /CREATION_NOT_PROVEN/],
  ['unproven Rewards discount', p => p.redemption.balanceAfter++, /APPLICATION_NOT_PROVEN/],
  ['different order total', p => p.order.total++, /CONTENT_NOT_PROVEN/],
  ['different ordered SKU', p => p.order.entries[0].sku = 'OTHER', /CONTENT_NOT_PROVEN/],
  ['missing order entry identity', p => delete p.order.entries[0].sku, /CONTENT_NOT_PROVEN/],
  ['explicit official financial clause remains mandatory', p => p.financialAcceptanceRequired = true, /FINANCIAL_ACCEPTANCE_NOT_PROVEN/],
]) test(`Rewards rejects ${name}`, () => {
  const proof = reward('CL'); edit(proof); assert.throws(() => rewardsOrderCreation(proof), signature);
});
for (const origin of ['BC', 'PDP']) test(`SC+/Trade-in allows the official alternative ${origin} without demanding both`, () => {
  assert.equal(alternativeOrigin({ officialAlternatives: ['BC', 'PDP'], observedOrigin: origin,
    requiredChecks: ['product', 'service', 'values'], checks: { product: true, service: true, values: true } }).status, 'PASS');
});
test('alternative paths preserve every expected-result clause and reject unapproved Cart-only substitution', () => {
  const proof = { officialAlternatives: ['BC', 'PDP'], observedOrigin: 'PDP',
    requiredChecks: ['product', 'service', 'values'], checks: { product: true, service: true, values: false } };
  assert.throws(() => alternativeOrigin(proof), /RESULT_CHECKS_NOT_PROVEN/);
  proof.checks.values = true; proof.observedOrigin = 'CART';
  assert.throws(() => alternativeOrigin(proof), /ORIGIN_NOT_PROVEN/);
});
