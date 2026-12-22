const { test } = require('node:test');
const assert = require('node:assert/strict');
const { expect } = require('@playwright/test');
const { activeKnownDefects } = require('../../scripts/annotate-known-defects-dashboard.cjs');
const registry = require('../../governance/known-defects.json');

function finding(issues) {
  try { expect(issues, 'desktop visual findings by page').toEqual([]); }
  catch (error) { return error.message; }
  throw Error('Expected an audit finding');
}
const row = { samId: 'SAM-24806', status: 'FAIL', errorCount: 1, error: finding([['pdp',['copyright']]]) };
function classify(change = {}, scope = {}) {
  return activeKnownDefects({market:'CL', environment:'S2/STG2', store:'BASE_STORE',
    ...scope, tests:[{...row,...change}]}, registry).map(x => x.defect.jira);
}
test('CL desktop maps only a single PDP copyright failure to RT-806712', () => {
  assert.deepEqual(classify(), ['RT-806712']);
  for (const change of [{status:'PASS'}, {status:'BLOCKED'}, {errorCount:2}, {samId:'SAM-24807'},
    {error:'TimeoutError: copyright'}, {error:finding([['home',['copyright']]])},
    {error:finding([['pdp',['copyright','viewport']]])},
    {error:finding([['pdp',['copyright']],['payment',['copyright']]])},
    {error:row.error.replace('desktop visual', 'mobile visual')}]) assert.deepEqual(classify(change), []);
  for (const scope of [{market:'PE'}, {store:'EPP'}, {environment:'S1'}]) assert.deepEqual(classify({},scope), []);
});
