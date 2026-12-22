const { defects: peDefects, rejectionMessage } = require('./pePaymentDefects.cjs');
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { sanitize } = require("../reporting/evidence/sanitizer");

const TERMINAL_FAILURES = new Set(["failed", "timedOut", "interrupted"]);
const PREQA_CASES = new Set(['SAM-24964', 'SAM-24968', 'SAM-24969']);
const PREQA_AUTH_REQUIRED = /PREQA_AUTH_REQUIRED|The Chrome attached at https?:\/\/(?:127\.0\.0\.1|localhost):\d+ is not authenticated for PreQA2\./i;
const BLOCKED_PATTERN = /SystemParking|maintenance|auth(?:enticated)? state|credentials? (?:are|is) required|EPERM|environment prerequisite/i;
const AUTH_FAILURE_PATTERN = /auth|session|login|logged|credential|account/i;
const PAYMENT_OUTCOME_PATTERN = /PAYMENT_OUTCOME_UNCONFIRMED|ambiguous payment|confirmation remains unproven|existing order remains pending|do not create another order/i;
const AUTOMATION_STABILITY_PATTERN = /AUTOMATION_RECOVERY_EXHAUSTED|AUTOMATION_STALL|test timeout of \d+ms exceeded|page\.waitForURL|Target page, context or browser has been closed/i;
const ENVIRONMENT_FAILURE_PATTERN = /environment|backend|server|maintenance|unavailable|endpoint|cdp|network|(?:response body|request).*timed out|timeout.*(?:api|backend|delivery)|5\d\d\b/i;
const AUTOMATION_FAILURE_PATTERN = /locator|selector|strict mode|element.*(?:not found|not visible)|playwright|executable doesn.t exist|spawn (?:EPERM|ENOENT)|fixture/i;
const TEST_DATA_BLOCKED_PATTERN = /bogo|eligible|campaign|sku|product|test data|order code|address data|prerequisite/i;
const BOGO_BLOCKED_PATTERN = /bogo.*(?:eligible|product|sku)|(?:eligible|product|sku).*bogo/i;
const SC_PLUS_BLOCKED_PATTERN = /(?:Samsung Care\+|SC\+).*(?:eligible|expose|required|configured)|(?:eligible|expose|required|configured).*(?:Samsung Care\+|SC\+)/i;
const TRADE_IN_BLOCKED_PATTERN = /trade[- ]?in.*(?:eligible|product|sku|required|test data)|(?:eligible|product|sku|required|test data).*trade[- ]?in/i;

function classifyFailure(status, reason = "") {
  if (status === "SKIPPED-BLOCKED") {
    if (BOGO_BLOCKED_PATTERN.test(reason)) return "MISSING_BOGO_PRODUCT";
    if (SC_PLUS_BLOCKED_PATTERN.test(reason)) return "MISSING_SC_PLUS_PRODUCT";
    if (TRADE_IN_BLOCKED_PATTERN.test(reason)) return "MISSING_TRADE_IN_PRODUCT";
    if (AUTH_FAILURE_PATTERN.test(reason)) return "AUTH_BLOCKED";
    if (TEST_DATA_BLOCKED_PATTERN.test(reason)) return "TEST_DATA_BLOCKED";
    if (ENVIRONMENT_FAILURE_PATTERN.test(reason)) return "ENVIRONMENT_BLOCKED";
    return "PREREQUISITE_BLOCKED";
  }
  if (status !== "FAIL") return null;
  if (/MX_CART_STOCK_UNAVAILABLE:|MX BC loaded \d+ product links without the configured model/i.test(reason)) return "TEST_DATA_ERROR";
  if (PAYMENT_OUTCOME_PATTERN.test(reason)) return "PAYMENT_OUTCOME_UNCONFIRMED";
  if (AUTOMATION_STABILITY_PATTERN.test(reason)) return "AUTOMATION_STABILITY_ERROR";
  if (AUTH_FAILURE_PATTERN.test(reason)) return "AUTH_BLOCKED";
  if (ENVIRONMENT_FAILURE_PATTERN.test(reason)) return "ENVIRONMENT_ERROR";
  if (AUTOMATION_FAILURE_PATTERN.test(reason)) return "TEST_AUTOMATION_ERROR";
  return "FUNCTIONAL_FAIL";
}

function preferredBlockedReason(annotations, errors, fallback) {
  const explicit = annotations
    .filter((item) => ["skip", "qst-blocker"].includes(String(item?.type || "").toLowerCase()))
    .map((item) => item.description)
    .filter(Boolean)
    .at(-1);
  return explicit || errors[0] || fallback || "Test was skipped by an explicit runtime prerequisite.";
}

function safeArtifact(filePath, root) {
  if (!filePath) return null;
  const relative = path.relative(root, path.resolve(filePath)).replaceAll("\\", "/");
  if (relative.startsWith("../") || /(^|\/)playwright\/\.auth(\/|$)/i.test(relative)) return null;
  return relative;
}

function resolveGitCommit(root = process.cwd()) {
  if (process.env.GIT_COMMIT) return process.env.GIT_COMMIT;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim() || null;
  } catch {
    return null;
  }
}

function buildMxQstRuntimeSummary(report, {
  officialIds, root = process.cwd(), market = "MX", store = "BASE_STORE",
  suite = "P1/QST", environment = "S1/STG",
  buildNumber = process.env.BUILD_NUMBER || null,
  buildUrl = process.env.BUILD_URL || null,
  gitCommit = resolveGitCommit(root),
  timestamp = report?.stats?.startTime || new Date().toISOString(),
  titles = {},
} = {}) {
  const official = [...officialIds];
  const officialSet = new Set(official);
  const found = new Map();
  const visit = (node) => {
    for (const spec of node.specs || []) {
      const samIds = [...new Set((spec.title || "").match(/SAM-\d+/g) || [])].filter((id) => officialSet.has(id));
      if (!samIds.length) continue;
      const tests = spec.tests || [];
      const results = tests.flatMap((entry) => entry.results || []);
      const statuses = results.map((result) => result.status);
      const annotations = tests.flatMap((entry) => entry.annotations || []);
      const errors = results.flatMap((result) => result.errors || []).map((error) => error.message).filter(Boolean);
      const blockerNotes = annotations.filter((item) =>
        ["skip", "qst-blocker"].includes(String(item?.type || "").toLowerCase()));
      const reason = [...blockerNotes.map((item) => item.description), ...errors].filter(Boolean).join(" | ");
      const failed = statuses.some((status) => TERMINAL_FAILURES.has(status));
      const preqaAuthBlocked = failed && market === 'MX' && samIds.every(id => PREQA_CASES.has(id)) &&
        errors.length > 0 && errors.every(error => PREQA_AUTH_REQUIRED.test(error));
      // An existing exclusive submission marker stops the case before checkout.
      // Keep it gating, and never reclassify a failed or ambiguous submit itself.
      const heldSubmission = store === "BASE_STORE" && samIds.length === 1 &&
        results.length === 1 && statuses[0] === "failed" && errors.length === 1 &&
        errors[0].split(/\r?\n/, 1)[0] ===
          `Error: BLOCKED: ${market} ${samIds[0]} prior submission requires reconciliation before another order`;
      const retainedPeRejection = market === 'PE' && store === 'BASE_STORE' && /^S2(?:\/STG2)?$/.test(environment) &&
        samIds.length === 1 && results.length === 1 && statuses[0] === 'failed' &&
        errors.length === 1 && peDefects.some(d => d.id === samIds[0] &&
          errors[0].split(/\r?\n/, 1)[0] === 'Error: ' + rejectionMessage(d, true));
      const blocked = heldSubmission || retainedPeRejection || (statuses.length > 0 && statuses.every((status) => status === "skipped")) || (failed && BLOCKED_PATTERN.test(reason)) || preqaAuthBlocked;
      const status = !statuses.length ? "NOT_RUN" : blocked ? "SKIPPED-BLOCKED" : failed ? "FAIL" : "PASS";
      const last = results.at(-1) || {};
      const attachments = results.flatMap((result) => result.attachments || []).map((attachment) => ({
        name: attachment.name || null,
        contentType: attachment.contentType || null,
        path: safeArtifact(attachment.path, root),
      })).filter((attachment) => attachment.path);
      for (const samId of samIds) found.set(samId, sanitize({
        samId, title: spec.title, market, store, suite, environment, status,
        // Playwright code frames contain " | " too. Preserve the actual count instead of parsing joined messages.
        ...(failed && ((market === 'PE' && peDefects.some(d => d.id === samId)) ||
          (market === 'CL' && ['SAM-24825', 'SAM-24806'].includes(samId))) ? { errorCount: errors.length } : {}),
        failureType: heldSubmission ? "PAYMENT_OUTCOME_UNCONFIRMED" : classifyFailure(status, reason),
        duration: results.reduce((sum, result) => sum + (result.duration || 0), 0),
        error: status === "FAIL" ? errors.join(" | ") || null : null,
        blockedReason: status === "SKIPPED-BLOCKED" ? preferredBlockedReason(annotations, errors, reason) : null,
        testFile: spec.file ? safeArtifact(spec.file, root) : null,
        attachments, startTime: last.startTime || null, buildNumber, gitCommit, timestamp,
      }));
    }
    for (const child of node.suites || []) visit(child);
  };
  for (const suiteNode of report.suites || []) visit(suiteNode);

  const tests = official.map((samId) => found.get(samId) || {
    samId, title: titles[samId] || null, market, store, suite, environment, status: "NOT_RUN", failureType: null, duration: 0,
    error: null, blockedReason: "Official TC was not present in this execution result.", testFile: null, attachments: [], startTime: null,
    buildNumber, gitCommit, timestamp,
  });
  const count = (status) => tests.filter((entry) => entry.status === status).length;
  const summary = {
    official: official.length,
    executed: count("PASS") + count("FAIL"),
    passed: count("PASS"), failed: count("FAIL"), blocked: count("SKIPPED-BLOCKED"), notRun: count("NOT_RUN"),
    passRate: count("PASS") + count("FAIL") ? count("PASS") / (count("PASS") + count("FAIL")) * 100 : 0,
    duration: tests.reduce((sum, entry) => sum + entry.duration, 0),
  };
  if (summary.passed + summary.failed + summary.blocked + summary.notRun !== summary.official) throw new Error("MX QST runtime summary does not reconcile with official scope.");
  const targetIds = official;
  const executionMode = targetIds.length < Number(process.env.MX_QST_FULL_P1_COUNT || 29) ? "TARGETED" : "FULL";
  return sanitize({
    schemaVersion: 1, buildNumber, buildUrl, gitCommit, timestamp, market, store, suite, environment,
    executionMode, targetIds, branch: process.env.BRANCH_NAME || process.env.GIT_BRANCH || null,
    executionPolicy: process.env.EXECUTION_MODE || null, summary, tests,
  });
}

function writeRuntimeSummary(filePath, summary) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(summary, null, 2));
}

module.exports = { buildMxQstRuntimeSummary, writeRuntimeSummary, safeArtifact, resolveGitCommit };
