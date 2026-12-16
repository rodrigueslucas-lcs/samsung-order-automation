const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const registry = require('../../governance/known-defects.json');
const { activeKnownDefects } = require('../../scripts/annotate-known-defects-dashboard.cjs');

const root = path.resolve(__dirname, '../..');

test('CL S2 SAM-24803 is linked only to the proven post-application model failure', () => {
  const defect = registry.defects.find(item =>
    item.market === 'CL'
    && item.environment === 'S2'
    && item.store === 'BASE_STORE'
    && item.samId === 'SAM-24803'
  );

  assert.ok(defect, 'CL S2 SAM-24803 must have an active registry entry.');
  assert.equal(defect.jira, 'SAM-25150');
  assert.equal(defect.classification, 'KNOWN_DEFECT');
  assert.equal(defect.status, 'OPEN');

  const runtime = {
    market: 'CL',
    environment: 'S2/STG2',
    store: 'BASE_STORE',
    suite: 'P1/QST',
    summary: { official: 31, executed: 0, passed: 0, failed: 0, blocked: 1, notRun: 30 },
    tests: [{
      samId: 'SAM-24803',
      title: 'Verify Recycle & Save Trade-in on cart page',
      status: 'SKIPPED-BLOCKED',
      failureType: 'TEST_DATA_BLOCKED',
      blockedReason: 'eligible CL Trade-in PDP SKU/test data is required.',
    }],
  };

  const active = activeKnownDefects(runtime, registry);
  assert.equal(active.length, 0);
  for (const [samId, error] of [['SAM-24803','Error: The saved S2 CL storefront session is signed out.'],['SAM-24824','Error: AUTH RECOVERY REQUIRED'],['SAM-24824','Error: TimeoutError']]) {
    assert.deepEqual(activeKnownDefects({...runtime,tests:[{samId,status:'FAIL',error}]},registry),[]);
  }
  runtime.tests=[{samId:'SAM-24803',status:'FAIL',error:'Error: CL_RECYCLE_CART_MODEL_MISSING_AFTER_APPLICATION'}];
  const matched=activeKnownDefects(runtime,registry);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].defect.jira, 'SAM-25150');
  assert.equal(matched[0].test.samId, 'SAM-24803');
});
