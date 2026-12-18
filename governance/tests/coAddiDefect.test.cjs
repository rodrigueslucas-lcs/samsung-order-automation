const test = require('node:test');
const assert = require('node:assert/strict');
const registry = require('../known-defects.json');
const { activeKnownDefects } = require('../../scripts/annotate-known-defects-dashboard.cjs');
const { evaluateCoCampaignExit } = require('../../scripts/co-qst-exit-policy.cjs');
const { matchesKnownDefectEvidence } = require('../../reporting/knownDefectEvidence.cjs');

const blockedReason = 'BLOCKED: CO S2 co-addipay selected. Manual submitOrder 601 payment generic error, no iframe. Submission suspended pending provider revalidation. No automated order.';
const row = { samId: 'SAM-24914', status: 'SKIPPED-BLOCKED', blockedReason };
const runtime = { market: 'CO', environment: 'S2', store: 'BASE_STORE', tests: [row] };
const defect = registry.defects.find(d => d.jira === 'RT-806107');

test('automated CO Addi rejection requires a single matching error, POST result and alert', () => {
  const message = 'Error: RT-806107 CO S2 co-addipay submitOrder 601 payment generic error, no iframe';
  const failed = { samId: 'SAM-24914', status: 'FAIL', error: message, errorCount: 1 };
  const automated = { ...runtime, tests: [failed] };
  assert.deepEqual(activeKnownDefects(automated, registry), [{ defect, test: failed }]);
  assert.ok(matchesKnownDefectEvidence(defect, { status: 'failed', statusDetails: { message } }));
  for (const change of [{ errorCount: 2 }, { error: message.replace('601','501') },
    { error: message.replace('co-addipay','co-cobrePse') }, { errors:[{message:'teardown'}] },
    { error: '601 payment generic error' }, { status: 'PASS' }]) {
    assert.deepEqual(activeKnownDefects({ ...runtime, tests:[{ ...failed, ...change }] }, registry), []);
  }
  const outcome = data => ({ name:'CO Addi submit outcome', contentType:'application/json',
    body:Buffer.from(JSON.stringify({ http:200, code:'601', known:true, ...data })).toString('base64') });
  const alert = { name:'CO Addi payment error', contentType:'image/png', body:'iVBORw==' };
  const evaluate = (attachments, change = {}) => {
    const result = { status:'failed', errors:[{ message }], error:{ message }, attachments, ...change };
    const report = { specs:[{ title:'SAM-24914 @qst', tests:[{ results:[result] }] }], errors:[] };
    return evaluateCoCampaignExit({ runtime:automated, report, phases:[{status:1, report}], registry });
  };
  assert.deepEqual(evaluate([outcome(), alert]), {exitCode:0, knownDefectIds:['SAM-24914']});
  for (const attachments of [[outcome()], [alert], [outcome({http:500}),alert],
    [outcome({known:false}),alert], [outcome({code:'301'}),alert], [outcome(),outcome(),alert]]) {
    assert.equal(evaluate(attachments).exitCode, 1);
  }
  assert.equal(evaluate([outcome(),alert], { errors:[{message},{message:'other'}] }).exitCode, 1);
});

test('Addi retained manual rejection is visible to Executive and Allure without a PASS or new submission', () => {
  assert.deepEqual(activeKnownDefects(runtime, registry), [{ defect, test: row }]);
  assert.equal(defect.url, 'https://jira.secext.samsung.net/browse/RT-806107');
  assert.ok(matchesKnownDefectEvidence(defect, { status: 'skipped', statusDetails: { message: blockedReason } }));
  const report = { suites: [], errors: [] };
  const campaign = { runtime, report, phases: [{ status: 0, report }], registry };
  assert.equal(evaluateCoCampaignExit(campaign).exitCode, 0);
  assert.equal(evaluateCoCampaignExit({ ...campaign, sessionGateFailed: true }).exitCode, 1);
  assert.equal(evaluateCoCampaignExit({ ...campaign, runtime: { ...runtime, tests: [{ ...row, status: 'FAIL' }] } }).exitCode, 1);
});

test('RT-806107 excludes other scopes, PSE, unknown outcomes and unrelated failures', () => {
  for (const change of [{ environment: 'S1' }, { market: 'PE' }, { store: 'EPP' }])
    assert.deepEqual(activeKnownDefects({ ...runtime, ...change }, registry), []);
  for (const change of [{ status: 'PASS' }, { status: 'FAIL' }, { error: 'timeout' }, { errorCount: 1 },
    { errors: [{ message: 'teardown failed' }] }, { samId: 'SAM-24912' },
    { blockedReason: 'CO_ADDI_REQUIRED_NOT_OFFERED' }, { blockedReason: '601 payment generic error' },
    { blockedReason: blockedReason.replace('co-addipay', 'co-cobrePse') },
    { blockedReason: blockedReason.replace('601', '501') }, { blockedReason: blockedReason.replace('no iframe', 'iframe') }])
    assert.deepEqual(activeKnownDefects({ ...runtime, tests: [{ ...row, ...change }] }, registry), []);
  assert.deepEqual(activeKnownDefects(runtime, { defects: [{ ...defect, status: 'CLOSED' }] }), []);
});
