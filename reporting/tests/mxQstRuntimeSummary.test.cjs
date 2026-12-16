const assert = require("node:assert/strict");
const test = require("node:test");
const { buildMxQstRuntimeSummary, safeArtifact } = require("../../utils/mxQstRuntimeSummary.cjs");

test('submission holds block only the exact market and case, leaving actual failures intact', () => {
  const id = 'SAM-25096';
  const message = 'Error: BLOCKED: PE SAM-25096 prior submission requires reconciliation before another order\n    at hold.assertClear';
  const result = { status: 'failed', errors: [{ message }] };
  const report = { suites: [{ specs: [{ title: id, tests: [{ results: [result] }] }] }] };
  const read = (market = 'PE') => buildMxQstRuntimeSummary(report, { officialIds: [id], market }).tests[0];
  assert.equal(read().status, 'SKIPPED-BLOCKED');
  assert.equal(read().failureType, 'PAYMENT_OUTCOME_UNCONFIRMED');
  assert.match(read().blockedReason, /prior submission/);
  assert.equal(result.status, 'failed');
  assert.equal(read('CO').status, 'FAIL');
  result.errors.push({ message: 'HTTP 601' });
  assert.equal(read().status, 'FAIL');
  result.errors = [{ message: message.replace(id, 'SAM-25097') }];
  assert.equal(read().status, 'FAIL');
  result.errors = [{ message: 'PAYMENT_OUTCOME_UNCONFIRMED: submission returned 601' }];
  assert.equal(read().status, 'FAIL');
});

test('late WMC expiration blocks only the three PreQA cases and preserves raw failed evidence', () => {
  const cases = ['SAM-24964', 'SAM-24968', 'SAM-24969', 'SAM-24995'];
  const report = { suites: [{ specs: cases.map(id => ({ title: id, tests: [{ results: [{ status: 'failed', errors: [{ message: 'PREQA_AUTH_REQUIRED: The Chrome attached at http://127.0.0.1:9223 is not authenticated for PreQA2.' }] }] }] })) }] };
  const result = buildMxQstRuntimeSummary(report, { officialIds: cases, environment: 'S2/STG2' });
  assert.deepEqual(result.tests.map(row => row.status), ['SKIPPED-BLOCKED', 'SKIPPED-BLOCKED', 'SKIPPED-BLOCKED', 'FAIL']);
  assert.equal(result.tests[0].failureType, 'AUTH_BLOCKED');
  assert.equal(report.suites[0].specs[0].tests[0].results[0].status, 'failed');
  report.suites[0].specs[1].tests[0].results[0].errors.push({ message: 'locator: unexpected GNB validation failure' });
  assert.equal(buildMxQstRuntimeSummary(report, { officialIds: cases }).tests[1].status, 'FAIL', 'an unrelated failure must not be hidden by an auth gate');
  report.suites[0].specs[1].tests[0].results[0].errors.pop();
  report.suites[0].specs[0].tests[0].results[0].errors[0].message = 'locator: expected the GNB mobile link to be visible';
  assert.equal(buildMxQstRuntimeSummary(report, { officialIds: cases }).tests[0].status, 'FAIL');
  assert.equal(buildMxQstRuntimeSummary(report, { officialIds: cases, market: 'PE' }).tests[1].status, 'FAIL');
});

test("MX failure classification ignores business metadata and distinguishes stock rejection from outages", () => {
  const cases = [
    ["SAM-1", "Configured PDP add-to-cart returned HTTP 400.", "FUNCTIONAL_FAIL"],
    ["SAM-2", "MX_CART_STOCK_UNAVAILABLE: Add rejected for product GIFT-1.", "TEST_DATA_ERROR"],
    ["SAM-3", "MX BC loaded 10 product links without the configured model TEST-SKU.", "TEST_DATA_ERROR"],
    ["SAM-4", "Configured PDP add-to-cart returned HTTP 503.", "ENVIRONMENT_ERROR"],
    ["SAM-5", "locator.click: element not visible", "TEST_AUTOMATION_ERROR"],
  ];
  const report = { suites: [{ specs: cases.map(([samId, message]) => ({
    title: samId,
    tests: [{
      annotations: [{ type: "business-evidence", description: '{"environment":"S2","account":"registered"}' }],
      results: [{ status: "failed", errors: [{ message }] }],
    }],
  })) }] };
  const summary = buildMxQstRuntimeSummary(report, { officialIds: cases.map(([samId]) => samId) });
  assert.deepEqual(summary.tests.map(row => row.failureType), cases.map(([, , type]) => type));
  assert.equal(summary.summary.failed, cases.length);
});

test("runtime summary reconciles all canonical statuses", () => {
  const report = { suites: [{ specs: [
    { title: "SAM-1 works", file: "tests/a.spec.js", tests: [{ results: [{ status: "passed", duration: 10, attachments: [] }] }] },
    { title: "SAM-2 fails", file: "tests/b.spec.js", tests: [{ results: [{ status: "failed", duration: 20, errors: [{ message: "assertion" }] }] }] },
    { title: "SAM-3 blocked", file: "tests/c.spec.js", tests: [{ annotations: [{ description: "environment prerequisite" }], results: [{ status: "skipped", duration: 0 }] }] },
  ] }] };
  const value = buildMxQstRuntimeSummary(report, { officialIds: ["SAM-1", "SAM-2", "SAM-3", "SAM-4"] });
  assert.deepEqual(value.summary, { official: 4, executed: 2, passed: 1, failed: 1, blocked: 1, notRun: 1, passRate: 50, duration: 30 });
  assert.deepEqual(value.tests.map(({ status }) => status), ["PASS", "FAIL", "SKIPPED-BLOCKED", "NOT_RUN"]);
});

test("runtime summary distinguishes known PE BOGO and SC+ test-data blockers", () => {
  const report = { suites: [{ specs: [
    {
      title: "SAM-25068 Verify BOGO product on cart page",
      file: "tests/bogo.spec.js",
      tests: [{
        annotations: [{ type: "skip", description: "A currently eligible PE BOGO product is required for this environment." }],
        results: [{ status: "skipped", duration: 0, attachments: [] }],
      }],
    },
    {
      title: "SAM-25074 SC+ on cart page",
      file: "tests/sc-plus.spec.js",
      tests: [{
        annotations: [{ type: "skip", description: "Configured PE SKU does not currently expose SC+; provide a verified SC+-eligible PE_QST_PDP_URL/PE_QST_SKU." }],
        results: [{ status: "skipped", duration: 0, attachments: [] }],
      }],
    },
  ] }] };

  const value = buildMxQstRuntimeSummary(report, { officialIds: ["SAM-25068", "SAM-25074"], market: "PE", environment: "S1/STG" });
  assert.equal(value.tests[0].status, "SKIPPED-BLOCKED");
  assert.equal(value.tests[0].failureType, "MISSING_BOGO_PRODUCT");
  assert.equal(value.tests[0].blockedReason, "A currently eligible PE BOGO product is required for this environment.");
  assert.equal(value.tests[1].status, "SKIPPED-BLOCKED");
  assert.equal(value.tests[1].failureType, "MISSING_SC_PLUS_PRODUCT");
  assert.equal(value.tests[1].blockedReason, "Configured PE SKU does not currently expose SC+; provide a verified SC+-eligible PE_QST_PDP_URL/PE_QST_SKU.");
});

test("runtime summary classifies CL Trade-in and SC+ prerequisites without failing them", () => {
  const report = { suites: [{ specs: [
    {
      title: "SAM-24803 Verify Recycle & Save Trade-in on cart page",
      file: "tests/markets/cl/qst/base-store/official-p1.spec.js",
      tests: [{
        annotations: [{ type: "skip", description: "CL QST environment prerequisite BLOCKED: eligible CL Trade-in SKU/test data is required." }],
        results: [{ status: "skipped", duration: 0, attachments: [] }],
      }],
    },
    {
      title: "SAM-24804 SC+ on cart page",
      file: "tests/markets/cl/qst/base-store/official-p1.spec.js",
      tests: [{
        annotations: [{ type: "skip", description: "CL QST environment prerequisite BLOCKED: eligible CL Samsung Care+ SKU/test data is required." }],
        results: [{ status: "skipped", duration: 0, attachments: [] }],
      }],
    },
  ] }] };

  const value = buildMxQstRuntimeSummary(report, { officialIds: ["SAM-24803", "SAM-24804"], market: "CL", environment: "S2/STG2" });
  assert.equal(value.summary.failed, 0);
  assert.equal(value.summary.blocked, 2);
  assert.equal(value.tests[0].status, "SKIPPED-BLOCKED");
  assert.equal(value.tests[0].failureType, "MISSING_TRADE_IN_PRODUCT");
  assert.equal(value.tests[1].status, "SKIPPED-BLOCKED");
  assert.equal(value.tests[1].failureType, "MISSING_SC_PLUS_PRODUCT");
});

test("runtime summary reports browser/test stalls as automation stability, not environment errors", () => {
  const report = { suites: [{ specs: [{
    title: "SAM-25061 Able to add to Cart from PDP",
    file: "tests/markets/pe/qst/base-store/safe-reuse.spec.js",
    tests: [{ results: [{
      status: "timedOut",
      duration: 180000,
      errors: [{ message: "Test timeout of 180000ms exceeded. page.waitForURL: Target page, context or browser has been closed" }],
      attachments: [],
    }] }],
  }] }] };
  const value = buildMxQstRuntimeSummary(report, { officialIds: ["SAM-25061"], market: "PE", environment: "S2/STG2" });
  assert.equal(value.tests[0].status, "FAIL");
  assert.equal(value.tests[0].failureType, "AUTOMATION_STABILITY_ERROR");
});

test("runtime summary keeps an ambiguous payment outcome distinct and non-retriable", () => {
  const report = { suites: [{ specs: [{
    title: "SAM-25099 Verify Order Confirmation page",
    file: "tests/markets/pe/qst/base-store/official-gap-safe.spec.js",
    tests: [{ results: [{
      status: "failed",
      duration: 45000,
      errors: [{ message: "PAYMENT_OUTCOME_UNCONFIRMED: submit was attempted once; Samsung confirmation remains unproven. Do not create another order." }],
      attachments: [],
    }] }],
  }] }] };
  const value = buildMxQstRuntimeSummary(report, { officialIds: ["SAM-25099"], market: "PE", environment: "S2/STG2" });
  assert.equal(value.tests[0].status, "FAIL");
  assert.equal(value.tests[0].failureType, "PAYMENT_OUTCOME_UNCONFIRMED");
});

test("auth artifacts cannot be published", () => {
  assert.equal(safeArtifact("playwright/.auth/mx-s1-user.json", process.cwd()), null);
});
