const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { normalizeEnvironment, activeKnownDefects, annotateDashboard } = require('../../scripts/annotate-known-defects-dashboard.cjs');
const registry = require('../../governance/known-defects.json');

test('MX S2 EPP cash RT-779284 is linked only to its exact cash signature',()=>{
 const current={market:'MX',environment:'S2',store:'EPP',tests:[{samId:'SAM-25046',status:'SKIPPED-BLOCKED',blockedReason:'ENVIRONMENT_DEFECT: MX_EPP_CASH_TRANSACTION_FAILED pymesmx'}]};
 assert.equal(activeKnownDefects(current,registry)[0].defect.jira,'RT-779284');
 for(const blockedReason of ['TimeoutError','AUTH_OR_ENTITLEMENT_REQUIRED','AMBIGUOUS_EPP_ORDER_ATTEMPT','PAYMENT_FLOW_NOT_PROVEN'])assert.equal(activeKnownDefects({...current,tests:[{samId:'SAM-25046',status:'FAIL',blockedReason}]},registry).length,0);
 assert.equal(activeKnownDefects({...current,tests:[{samId:'SAM-25046',status:'FAIL',error:'Unrelated fixture failure',annotations:[{type:'known-defect',description:'MX_EPP_CASH_TRANSACTION_FAILED pymesmx'}]}]},registry).length,0);
 for(const change of [{market:'PE'},{environment:'S1'},{store:'BASE_STORE'}])assert.equal(activeKnownDefects({...current,...change},registry).length,0);
});

test('CL S2 EPP footer defect requires the exact empty-footer signature, not a generic failure',()=>{
 const current={market:'CL',environment:'S2',store:'EPP',tests:[{samId:'SAM-24841',status:'SKIPPED-BLOCKED',blockedReason:'ENVIRONMENT_DEFECT: MISSING_EXPECTED_CART_FOOTER'}]};
 assert.equal(activeKnownDefects(current,registry)[0].defect.jira,'SAM-25146');
 for(const blockedReason of ['Product missing','TimeoutError','Partial footer label mismatch'])assert.equal(activeKnownDefects({...current,tests:[{samId:'SAM-24841',status:'FAIL',blockedReason}]},registry).length,0);
 assert.equal(activeKnownDefects({...current,environment:'S1'},registry).length,0);
});

test('PE S2 EPP empty-footer mapping cannot hide product or auth failures',()=>{
 const current={market:'PE',environment:'S2',store:'EPP',tests:[{samId:'SAM-25114',status:'SKIPPED-BLOCKED',blockedReason:'ENVIRONMENT_DEFECT: MISSING_EXPECTED_CART_FOOTER'}]};
 assert.equal(activeKnownDefects(current,registry)[0].defect.jira,'SAM-25146');
 for(const blockedReason of ['TimeoutError','Product missing','AUTH_OR_ENTITLEMENT_REQUIRED','Partial footer label mismatch'])assert.equal(activeKnownDefects({...current,tests:[{samId:'SAM-25114',status:'FAIL',blockedReason}]},registry).length,0);
 assert.equal(activeKnownDefects({...current,environment:'S1'},registry).length,0);
});

function runtime(status = 'SKIPPED-BLOCKED') {
  return {
    market: 'MX',
    environment: 'S2/STG2',
    store: 'BASE_STORE',
    suite: 'P1/QST',
    summary: { official: 29, executed: 28, passed: 25, failed: 3, blocked: 1, notRun: 0 },
    tests: [
      { samId: 'SAM-25010', title: 'Track Order with email and Order ID', status, failureType: 'TEST_DATA_BLOCKED', blockedReason: 'KNOWN DEFECT RT-738525 · MX Guest Track Order accepts OTP but cannot resolve MX-QA in the current BaseSite.' },
    ],
  };
}

function backToTopRuntime({ market, environment, status = 'FAIL' }) {
  const samId = market === 'PE' ? 'SAM-25094' : 'SAM-24911';
  return {
    market,
    environment,
    store: 'BASE_STORE',
    suite: 'P1/QST',
    summary: {
      official: market === 'PE' ? 28 : 29,
      executed: status === 'SKIPPED-BLOCKED' ? 0 : 1,
      passed: 0,
      failed: status === 'FAIL' ? 1 : 0,
      blocked: status === 'SKIPPED-BLOCKED' ? 1 : 0,
      notRun: 0,
    },
    tests: [
      { samId, title: 'Verify Back to Top', status, failureType: 'FUNCTIONAL_DEFECT',
        ...(market === 'CO' && status === 'SKIPPED-BLOCKED' ? {
          blockedReason: 'KNOWN DEFECT RT-746043: CO S2 cart footer loaded, but no Back to Top control rendered after scrolling.'
        } : market === 'CO' && status === 'FAIL' && environment === 'S1/STG1' ? {
          error: 'CO S1 cart footer loaded, but no Back to Top control rendered. Verify manually on /co/cart after scrolling to the bottom.'
        } : {}) },
    ],
  };
}

function peFooterRuntime({ environment = 'S1/STG1', status = 'FAIL' } = {}) {
  const blocked = ['BLOCKED', 'SKIPPED-BLOCKED'].includes(status) ? 2 : 0;
  return {
    market: 'PE',
    environment,
    store: 'BASE_STORE',
    suite: 'P1/QST',
    summary: {
      official: 28,
      executed: status === 'SKIPPED-BLOCKED' ? 0 : 2,
      passed: status === 'PASS' ? 2 : 0,
      failed: status === 'FAIL' ? 2 : 0,
      blocked,
      notRun: 0,
    },
    tests: [
      { samId: 'SAM-25062', title: 'Cart page UI', status, failureType: 'FUNCTIONAL_DEFECT' },
      { samId: 'SAM-25079', title: 'UI validation in desktop view', status, failureType: 'FUNCTIONAL_DEFECT' },
    ],
  };
}

function clTradeInRuntime({ environment = 'S1/STG1', status = 'FAIL' } = {}) {
  return {
    market: 'CL',
    environment,
    store: 'BASE_STORE',
    suite: 'P1/QST',
    summary: {
      official: 38,
      executed: status === 'SKIPPED-BLOCKED' ? 0 : 1,
      passed: status === 'PASS' ? 1 : 0,
      failed: status === 'FAIL' ? 1 : 0,
      blocked: ['BLOCKED', 'SKIPPED-BLOCKED'].includes(status) ? 1 : 0,
      notRun: 0,
    },
    tests: [
      { samId: 'SAM-25075', title: 'Verify Trade-in on cart page', status, failureType: 'FUNCTIONAL_DEFECT' },
    ],
  };
}

function dashboardHtml() {
  return `<!doctype html><html><head></head><body>
  <div class="hero-kpis"><article class="kpi warn"><small>Blocked</small><b>1</b><span>Known prerequisites</span></article></div>
  <div class="result-bar"><span class="pass" style="width:86.20689655172413%" title="PASS: 25"></span><span class="fail" style="width:10.344827586206897%" title="FAIL: 3"></span><span class="blocked" style="width:3.4482758620689653%" title="BLOCKED: 1"></span></div>
  <div class="result-legend"><span><i class="pass"></i><b>25</b> PASS</span><span><i class="fail"></i><b>3</b> FAIL</span><span><i class="blocked"></i><b>1</b> BLOCKED</span></div>
  <div class="attention-list"><article><div><a class="sam-link" href="#">SAM-25010</a><span>Track Order with email and Order ID</span></div><span class="chip warn-chip">BLOCKED</span><span class="category">TEST DATA BLOCKED</span><p>Known environment defect</p><div class="evidence"></div></article></div>
  <div class="grid runtime-kpis"><article class="kpi warn"><small>Blocked</small><b>1</b><span>Known prerequisites</span></article></div>
  <div class="table-wrap execution-table"><table><tbody><tr><td><a class="sam-link" href="#">SAM-25010</a><small>Track Order with email and Order ID</small></td><td><span class="chip warn-chip">BLOCKED</span></td><td>TEST DATA BLOCKED</td><td>4.7m</td><td></td><td>Known environment defect</td></tr></tbody></table></div>
  </body></html>`;
}

test('known-defect registry maps SAM-25010 to the created RT', () => {
  const defect = registry.defects.find(item => item.samId === 'SAM-25010');
  assert.ok(defect);
  assert.equal(defect.jira, 'RT-738525');
  assert.equal(defect.url, 'https://jira.secext.samsung.net/browse/RT-738525');
  assert.equal(defect.classification, 'KNOWN_DEFECT');
  assert.equal(normalizeEnvironment('S2/STG2'), 'S2');
  assert.equal(activeKnownDefects(runtime(), registry).length, 1);
});

test('CO Back to Top does not quarantine a static skip, missing mass or unrelated failure', () => {
  for (const patch of [
    { blockedReason: undefined },
    { blockedReason: 'BLOCKED: known CO STG2 storefront issue.' },
    { blockedReason: 'The cart has no tooltip trigger for the official stacking scenario.' },
    { error: 'TimeoutError: cart navigation failed' },
    { status: 'FAIL', error: 'Cart footer is empty.' },
  ]) {
    const runtime = backToTopRuntime({market:'CO',environment:'S2/STG2',status:'SKIPPED-BLOCKED'});
    Object.assign(runtime.tests[0], patch);
    assert.equal(activeKnownDefects(runtime, registry).length, 0);
  }
});

test('RT-746043 maps PE and CO Back to Top in S1 and S2 only when actionable', () => {
  const scenarios = [
    { market: 'PE', environment: 'S1/STG1', samId: 'SAM-25094' },
    { market: 'PE', environment: 'S2/STG2', samId: 'SAM-25094' },
    { market: 'CO', environment: 'S1/STG1', samId: 'SAM-24911' },
    { market: 'CO', environment: 'S2/STG2', samId: 'SAM-24911', status: 'SKIPPED-BLOCKED' },
  ];

  for (const scenario of scenarios) {
    const active = activeKnownDefects(backToTopRuntime(scenario), registry);
    assert.equal(active.length, 1, `${scenario.market} ${scenario.environment} must map exactly one Back to Top defect.`);
    assert.equal(active[0].defect.samId, scenario.samId);
    assert.equal(active[0].defect.jira, 'RT-746043');
    assert.equal(active[0].defect.url, 'https://jira.secext.samsung.net/browse/RT-746043');
    assert.equal(active[0].defect.classification, 'KNOWN_DEFECT');
  }

  assert.equal(activeKnownDefects(backToTopRuntime({ market: 'PE', environment: 'S1/STG1', status: 'PASS' }), registry).length, 0);
  assert.equal(activeKnownDefects(backToTopRuntime({ market: 'CO', environment: 'S2/STG2', status: 'PASS' }), registry).length, 0);
});

test('SAM-25146 maps PE S1 footer defect to SAM-25062 and SAM-25079 only when actionable', () => {
  for (const status of ['FAIL', 'BLOCKED', 'SKIPPED-BLOCKED']) {
    const active = activeKnownDefects(peFooterRuntime({ status }), registry);
    assert.equal(active.length, 2, `PE S1 footer defect must map both official TCs for ${status}.`);
    assert.deepEqual(active.map(({ defect }) => defect.samId).sort(), ['SAM-25062', 'SAM-25079']);
    for (const { defect } of active) {
      assert.equal(defect.jira, 'SAM-25146');
      assert.equal(defect.url, 'https://jira.secext.samsung.net/browse/SAM-25146');
      assert.equal(defect.classification, 'KNOWN_DEFECT');
    }
  }

  assert.equal(activeKnownDefects(peFooterRuntime({ environment: 'S2/STG2' }), registry).length, 0,
    'STG1 footer defect must not leak into PE S2 reporting.');
  assert.equal(activeKnownDefects(peFooterRuntime({ status: 'PASS' }), registry).length, 0,
    'Passing footer TCs must remain PASS and must not be relabeled as known defects.');
});

test('SAM-25150 maps CL S1 trade-in defect to SAM-25075 only when actionable', () => {
  for (const status of ['FAIL', 'BLOCKED', 'SKIPPED-BLOCKED']) {
    const active = activeKnownDefects(clTradeInRuntime({ status }), registry);
    assert.equal(active.length, 1, `CL S1 trade-in defect must map SAM-25075 for ${status}.`);
    assert.equal(active[0].defect.samId, 'SAM-25075');
    assert.equal(active[0].defect.jira, 'SAM-25150');
    assert.equal(active[0].defect.url, 'https://jira.secext.samsung.net/browse/SAM-25150');
    assert.equal(active[0].defect.classification, 'KNOWN_DEFECT');
  }

  assert.equal(activeKnownDefects(clTradeInRuntime({ environment: 'S2/STG2' }), registry).length, 0,
    'CL STG1 trade-in defect must not leak into CL S2 reporting.');
  assert.equal(activeKnownDefects(clTradeInRuntime({ status: 'PASS' }), registry).length, 0,
    'Passing CL trade-in TC must remain PASS and must not be relabeled as a known defect.');
});

test('dashboard visually separates a mapped defect without rewriting raw runtime truth', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smb-known-defect-'));
  try {
    fs.mkdirSync(path.join(dir, 'executive'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'runtime-summary.json'), JSON.stringify(runtime(), null, 2));
    fs.writeFileSync(path.join(dir, 'executive', 'index.html'), dashboardHtml());

    const result = annotateDashboard({ artifactDir: dir });
    assert.equal(result.annotated, true);
    assert.deepEqual(result.defects, ['RT-738525']);

    const raw = JSON.parse(fs.readFileSync(path.join(dir, 'runtime-summary.json'), 'utf8'));
    assert.equal(raw.tests[0].status, 'SKIPPED-BLOCKED');
    assert.equal(raw.summary.blocked, 1);

    const html = fs.readFileSync(path.join(dir, 'executive', 'index.html'), 'utf8');
    assert.match(html, /KNOWN DEFECT/);
    assert.match(html, /RT-738525/);
    assert.match(html, /https:\/\/jira\.secext\.samsung\.net\/browse\/RT-738525/);
    assert.match(html, /defect-chip/);
    assert.match(html, /Known Functional Defect/);
    assert.match(html, /known-defect-registry/);
    assert.match(html, /class="defect"/);
    assert.doesNotMatch(html, /<i class="blocked"><\/i><b>1<\/b> BLOCKED/);

    const defectStyle = html.match(/<style id="known-defect-style">([\s\S]*?)<\/style>/)?.[1] || '';
    assert.match(defectStyle, /--defect:#7047c7/);
    assert.match(defectStyle, /\.runtime-kpis\{grid-template-columns:repeat\(auto-fit,minmax\(150px,1fr\)\)!important\}/);
    assert.doesNotMatch(defectStyle, /\.hero-kpis/,
      'Known-defect styling must not override the executive overview 4x2 responsive KPI grid.');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('mapped Jira is not shown as a known defect when the current runtime passes', () => {
  assert.equal(activeKnownDefects(runtime('PASS'), registry).length, 0);
});

test('mixed failures and blockers count mapped defects once per KPI group and distribution', () => {
  const scenarios = [
    { market: 'CO', failed: 5, blocked: 4, known: 1, knownFailed: 1, knownBlocked: 0,
      tests: [{ samId: 'SAM-24911', status: 'FAIL', error: 'CO S1 cart footer loaded, but no Back to Top control rendered. Verify manually on /co/cart after scrolling to the bottom.' }] },
    { market: 'PE', failed: 3, blocked: 2, known: 2, knownFailed: 1, knownBlocked: 1,
      tests: [{ samId: 'SAM-25094', status: 'FAIL' }, { samId: 'SAM-25062', status: 'SKIPPED-BLOCKED' }] },
  ];
  for (const scenario of scenarios) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smb-mixed-defects-'));
    try {
      const data = { market: scenario.market, environment: 'S1', store: 'BASE_STORE',
        summary: { official: 29, failed: scenario.failed, blocked: scenario.blocked }, tests: scenario.tests };
      const kpis = `<article class="kpi bad"><small>Failed</small><b>${scenario.failed}</b><span>Current build</span></article><article class="kpi warn"><small>Blocked</small><b>${scenario.blocked}</b><span>Known prerequisites</span></article>`;
      const html = `<html><head></head><body><div class="hero-kpis">${kpis}</div><div class="runtime-kpis">${kpis}</div><div class="result-bar"><span class="fail" style="width:20%" title="FAIL: ${scenario.failed}"></span><span class="blocked" style="width:20%" title="BLOCKED: ${scenario.blocked}"></span></div><div class="result-legend"><span><i class="fail"></i><b>${scenario.failed}</b> FAIL</span><span><i class="blocked"></i><b>${scenario.blocked}</b> BLOCKED</span></div><div class="table-wrap execution-table"></div></body></html>`;
      fs.mkdirSync(path.join(dir, 'executive'));
      fs.writeFileSync(path.join(dir, 'runtime-summary.json'), JSON.stringify(data));
      fs.writeFileSync(path.join(dir, 'executive/index.html'), html);
      assert.equal(annotateDashboard({ artifactDir: dir }).count, scenario.known);
      const result = fs.readFileSync(path.join(dir, 'executive/index.html'), 'utf8');
      assert.equal((result.match(/class="kpi defect-kpi"/g) || []).length, 2, 'one defect card per KPI group');
      assert.equal((result.match(/class="defect" style=/g) || []).length, 1, 'one combined defect bar segment');
      assert.equal((result.match(/<i class="defect"><\/i>/g) || []).length, 1, 'one combined defect legend');
      assert.match(result, new RegExp(`<small>Known Defect</small><b>${scenario.known}</b>`));
      assert.match(result, new RegExp(`<small>Failed</small><b>${scenario.failed - scenario.knownFailed}</b>`));
      assert.match(result, new RegExp(`<small>Blocked</small><b>${scenario.blocked - scenario.knownBlocked}</b>`));
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'runtime-summary.json'))), data);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('CO S2 EPP cart footer links SAM24931 only on exact empty-footer evidence',()=>{const current={market:'CO',environment:'S2',store:'EPP',tests:[{samId:'SAM-24931',status:'SKIPPED-BLOCKED',blockedReason:'MISSING_EXPECTED_CART_FOOTER'}]};assert.equal(activeKnownDefects(current,registry)[0].defect.jira,'SAM-25146');assert.equal(activeKnownDefects({...current,tests:[{samId:'SAM-24931',status:'FAIL',error:'TimeoutError'}]},registry).length,0);});
