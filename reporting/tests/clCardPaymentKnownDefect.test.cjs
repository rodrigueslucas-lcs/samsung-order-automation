const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const registry = require("../../governance/known-defects.json");
const paymentFlow = fs.readFileSync(path.join(root, "flows/cl/paymentFlows.js"), "utf8");
const clSpec = fs.readFileSync(path.join(root, "tests/markets/cl/qst/base-store/official-p1.spec.js"), "utf8");

const blockedIds = ["SAM-24823", "SAM-24824"];

function findDefect(samId) {
  return registry.defects.find((defect) =>
    defect.market === "CL" &&
    defect.environment === "S2" &&
    defect.store === "BASE_STORE" &&
    defect.samId === samId
  );
}

test("CL S2 order-dependent official TCs are mapped to RT-751761", () => {
  for (const samId of blockedIds) {
    const defect = findDefect(samId);
    assert.ok(defect, `CL S2 ${samId} known-defect mapping is required`);
    assert.equal(defect.jira, "RT-751761");
    assert.equal(defect.classification, "KNOWN_DEFECT");
    assert.match(defect.url, /RT-751761$/);
  }
});

test("CL S2 revalidates bank transfer with the shared submission hold instead of a blanket skip", () => {
  assert.match(clSpec, /"SAM-24823", "Payment using Direct Bank Transfer", "transfer"/);
  assert.doesNotMatch(paymentFlow, /CL_S2_RT_751761_BLOCKED_IDS|blockClS2OrderClosureKnownDefect|KNOWN DEFECT RT-751761/);
  assert.match(paymentFlow, /ALLOW_PAYMENT_SUBMIT[\s\S]*transferHold\?\.assertClear\(\)[\s\S]*await reachDelivery\(browser/);
  assert.match(paymentFlow, /requirePaymentSubmitOptIn\(\)[\s\S]*transferHold\.begin\(\)[\s\S]*await payment\.placeOrderAndCapture/);
  assert.match(paymentFlow, /await completeClFlowSandbox[\s\S]*getByText\(publicOrderCode[\s\S]*transferHold\.confirmed\(result.orderCode\)/);
});

test("SAM-24825 keeps its independent Rewards prerequisite blocker", () => {
  assert.match(clSpec, /SAM-24825 @partial[\s\S]{0,300}confirmedAttempt/);
  assert.doesNotMatch(paymentFlow, /CL_S2_RT_751761_BLOCKED_IDS[\s\S]{0,200}"SAM-24825"/);
});

test("normal CL card and confirmation execute alongside installments and transfer", () => {
  assert.match(clSpec, /"SAM-24824", .*"installments"/);
  for (const id of ["SAM-24822", "SAM-24826"]) {
    assert.equal(findDefect(id), undefined, 'new failures in reactivated scenarios must not be masked by the old blanket defect');
  }
  assert.match(clSpec, /SAM-24826[\s\S]{0,400}kind: "card"/);
  assert.match(paymentFlow, /const paymentProduct = !transferHold \|\| Boolean\(process.env.CL_QST_PAYMENT_SKU\)/);
  assert.match(paymentFlow, /singleItem: true, paymentProduct \}/);
});
