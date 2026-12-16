const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const reusePlan = require("../governance/pe-qst-reuse-plan.json");
const knownDefectRegistry = require("../governance/known-defects.json");
const { activeKnownDefects } = require("./annotate-known-defects-dashboard.cjs");
const { testTitles } = require("../utils/qstS1Implementation");
const { buildMxQstRuntimeSummary, writeRuntimeSummary } = require("../utils/mxQstRuntimeSummary.cjs");
const { getPeQstConfig } = require("../config/markets/pe");

const listOnly = process.argv.includes("--list");
const targetEnvironment = String(process.env.PE_QST_ENVIRONMENT || process.env.ENVIRONMENT || "S2").toUpperCase();
if (!["S1", "S2"].includes(targetEnvironment)) throw new Error(`Unsupported PE QST environment: ${targetEnvironment}.`);

const configEnv = {
  ...process.env,
  PE_QST_ENVIRONMENT: targetEnvironment,
  PE_STOREFRONT_URL: process.env.PE_STOREFRONT_URL || (targetEnvironment === "S2"
    ? "https://stg2.shop.samsung.com/pe/"
    : "https://stg.shop.samsung.com/pe/"),
};
const config = getPeQstConfig(configEnv);
const environmentLabel = config.environmentLabel;
const root = path.resolve("tests/markets/pe/qst/base-store");
const playwrightCli = path.resolve("node_modules/@playwright/test/cli.js");
const artifactDir = path.resolve(process.env.PE_QST_ARTIFACT_DIR || process.env.MX_QST_ARTIFACT_DIR || "test-results/jenkins/pe-qst");
const reportFile = path.join(artifactDir, "results.json");
const runtimeSummaryFile = path.join(artifactDir, "runtime-summary.json");
const allureResultsDir = path.join(artifactDir, "allure-results");
const executiveDir = path.join(artifactDir, "executive");

const PE_BASE_P1_IDS = Object.freeze(
  Object.entries(reusePlan.cases)
    .filter(([, value]) => value.store === "BS")
    .map(([id]) => id)
    .sort()
);
if (PE_BASE_P1_IDS.length !== 28) {
  throw new Error(`PE Base Store P1 inventory drift: expected 28 official IDs, found ${PE_BASE_P1_IDS.length}.`);
}
const officialSet = new Set(PE_BASE_P1_IDS);
const requestedTargetIds = String(process.env.PE_QST_TARGET_IDS || "")
  .split(",")
  .map((value) => value.trim().toUpperCase())
  .filter(Boolean);
const unknownTargetIds = requestedTargetIds.filter((id) => !officialSet.has(id));
if (unknownTargetIds.length) throw new Error(`Unknown PE_QST_TARGET_IDS: ${unknownTargetIds.join(", ")}.`);
const executionIds = requestedTargetIds.length ? requestedTargetIds : PE_BASE_P1_IDS;
process.env.PE_QST_TARGET_IDS = requestedTargetIds.join(",");
configEnv.PE_QST_TARGET_IDS = requestedTargetIds.join(",");
configEnv.PE_QST_FULL_P1_COUNT = String(PE_BASE_P1_IDS.length);
const p1Pattern = `(?:${executionIds.join("|")})\\b`;

function specFilesUnder(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) return specFilesUnder(target);
    return entry.isFile() && entry.name.endsWith(".spec.js") ? [target] : [];
  });
}
const specFiles = specFilesUnder(root);
const allTitles = specFiles.flatMap((file) => testTitles(fs.readFileSync(file, "utf8")));
const officialTitles = allTitles.filter((title) => officialSet.has(title.match(/SAM-\d+/)?.[0]));
const implementedTitles = officialTitles.filter((title) => !/@not-run\b/i.test(title));
const representedIds = new Set(officialTitles.map((title) => title.match(/SAM-\d+/)?.[0]));
const implementedIds = new Set(implementedTitles.map((title) => title.match(/SAM-\d+/)?.[0]));
const missingIds = PE_BASE_P1_IDS.filter((id) => !representedIds.has(id));
const explicitNotRunIds = officialTitles
  .filter((title) => /@not-run\b/i.test(title))
  .map((title) => title.match(/SAM-\d+/)?.[0])
  .filter(Boolean);
const duplicateIds = PE_BASE_P1_IDS.filter((id) => implementedTitles.filter((title) => title.includes(id)).length > 1);

console.log(`[pe-qst] Official PE ${targetEnvironment} Base Store P1 scope: ${PE_BASE_P1_IDS.length} TCs.`);
if (requestedTargetIds.length) console.log(`[pe-qst] Targeted execution: ${executionIds.join(", ")}.`);
console.log(`[pe-qst] Represented in canonical Base Store scope: ${representedIds.size}/${PE_BASE_P1_IDS.length}.`);
console.log(`[pe-qst] Executable implementations: ${implementedIds.size}/${PE_BASE_P1_IDS.length}.`);
console.log(`[pe-qst] Explicit NOT_RUN: ${explicitNotRunIds.join(", ") || "none"}.`);
if (missingIds.length) {
  console.error(`[pe-qst] Missing canonical implementations: ${missingIds.join(", ")}`);
  process.exit(1);
}
if (duplicateIds.length) {
  console.error(`[pe-qst] Duplicate official PE IDs detected: ${duplicateIds.join(", ")}`);
  process.exit(1);
}

const args = [
  playwrightCli, "test", "tests/markets/pe/qst/base-store",
  "--workers=1", "--retries=0",
  "--grep", p1Pattern,
  "--output", path.join(artifactDir, "playwright"),
];
if (listOnly) args.push("--list", "--reporter=list");
else if (process.env.MX_QST_HEADLESS !== "1") args.splice(4, 0, "--headed");

if (listOnly) {
  const listed = spawnSync(process.execPath, args, { env: configEnv, stdio: "inherit" });
  process.exit(listed.status ?? 1);
}

for (const target of [
  reportFile,
  runtimeSummaryFile,
  path.join(artifactDir, "playwright"),
  path.join(artifactDir, "playwright-report"),
  path.join(artifactDir, "evidence"),
  allureResultsDir,
  path.join(artifactDir, "allure-report"),
  executiveDir,
]) fs.rmSync(target, { recursive: true, force: true });

const executionEnv = {
  ...configEnv,
  // The registered project runs first. Only this invocation may share its
  // actual card confirmation with the any-method confirmation scenario.
  PE_QST_CONFIRMATION_RUN: targetEnvironment === "S2" && !process.env.PE_QST_CONFIRMATION_METHOD &&
    executionIds.includes("SAM-25095") && executionIds.includes("SAM-25099")
    ? require("node:crypto").randomUUID() : "",
  TEST_ENV: environmentLabel,
  TEST_MARKET: "PE",
  TEST_STORE: "BASE_STORE",
  TEST_SUITE: "P1/QST",
  PE_QST_ENVIRONMENT: targetEnvironment,
  PE_QST_TARGET_IDS: requestedTargetIds.join(","),
  PE_QST_FULL_P1_COUNT: String(PE_BASE_P1_IDS.length),
  PE_STOREFRONT_URL: config.baseUrl.href,
  PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile,
  PLAYWRIGHT_HTML_OUTPUT_DIR: path.join(artifactDir, "playwright-report"),
  SMB_EVIDENCE_DIR: path.join(artifactDir, "evidence"),
  ENABLE_ALLURE: process.env.ENABLE_ALLURE || "0",
  ALLURE_RESULTS_DIR: allureResultsDir,
  ALLOW_PAYMENT_SUBMIT: process.env.ALLOW_PAYMENT_SUBMIT ?? "1",
  ALLOW_PROFILE_WRITE: process.env.ALLOW_PROFILE_WRITE ?? "1",
  BACKOFFICE_ENV: targetEnvironment.toLowerCase(),
};

const result = spawnSync(process.execPath, args, { env: executionEnv, stdio: "inherit" });

if (fs.existsSync(reportFile)) {
  const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
  const titles = Object.fromEntries(implementedTitles.map((title) => [title.match(/SAM-\d+/)?.[0], title]));
  const runtimeSummary = buildMxQstRuntimeSummary(report, {
    officialIds: executionIds,
    titles: Object.fromEntries(executionIds.map((id) => [id, titles[id]])),
    market: "PE",
    store: "BASE_STORE",
    environment: environmentLabel,
    suite: "P1/QST",
  });
  writeRuntimeSummary(runtimeSummaryFile, runtimeSummary);

  const executive = spawnSync(process.execPath, [
    path.resolve("reporting/executive-v3/generateExecutiveV3.cjs"),
    path.resolve("governance/preqa2-validation.json"),
    path.join(executiveDir, "index.html"),
    path.join(executiveDir, "history.json"),
    runtimeSummaryFile,
  ], { stdio: "inherit", env: executionEnv });
  if (executive.status !== 0) console.error("[pe-qst] Executive dashboard generation failed; raw runtime summary was preserved.");

  console.log(`\nPE ${targetEnvironment} BASE STORE P1 SUMMARY`);
  console.log(`Official=${runtimeSummary.summary.official} Executed=${runtimeSummary.summary.executed} Passed=${runtimeSummary.summary.passed} Failed=${runtimeSummary.summary.failed} Blocked=${runtimeSummary.summary.blocked} NotRun=${runtimeSummary.summary.notRun}`);

  const knownDefectIds = new Set(
    activeKnownDefects(runtimeSummary, knownDefectRegistry).map(({ defect }) => String(defect.samId || "").toUpperCase())
  );
  const acceptedDataBlockers = new Map([
    ["SAM-25068", "MISSING_BOGO_PRODUCT"],
    ["SAM-25074", "MISSING_SC_PLUS_PRODUCT"],
  ]);
  const targeted = requestedTargetIds.length > 0;
  const unexpectedFailures = runtimeSummary.tests.filter((test) =>
    test.status === "FAIL" && !knownDefectIds.has(String(test.samId || "").toUpperCase())
  );
  const unexpectedBlocked = runtimeSummary.tests.filter((test) => {
    if (test.status !== "SKIPPED-BLOCKED") return false;
    const samId = String(test.samId || "").toUpperCase();
    if (knownDefectIds.has(samId)) return false;
    return acceptedDataBlockers.get(samId) !== test.failureType;
  });
  const unexpectedNotRun = targeted ? [] : runtimeSummary.tests.filter((test) => test.status === "NOT_RUN");
  const runnerInfrastructureFailure = Boolean(result.error) || (result.status != null && ![0, 1].includes(result.status));

  if (knownDefectIds.size) {
    console.log(`[pe-qst] Non-gating known defects: ${[...knownDefectIds].join(", ")}.`);
  }
  const acceptedBlocked = runtimeSummary.tests.filter((test) =>
    test.status === "SKIPPED-BLOCKED" && acceptedDataBlockers.get(String(test.samId || "").toUpperCase()) === test.failureType
  );
  if (acceptedBlocked.length) {
    console.log(`[pe-qst] Non-gating known test-data blockers: ${acceptedBlocked.map((test) => `${test.samId}=${test.failureType}`).join(", ")}.`);
  }

  if (runnerInfrastructureFailure) {
    process.exitCode = result.status || 2;
  } else if (unexpectedFailures.length || unexpectedBlocked.length || unexpectedNotRun.length) {
    if (unexpectedFailures.length) console.error(`[pe-qst] Gating failures: ${unexpectedFailures.map((test) => test.samId).join(", ")}.`);
    if (unexpectedBlocked.length) console.error(`[pe-qst] Unexpected blockers: ${unexpectedBlocked.map((test) => `${test.samId}=${test.failureType}`).join(", ")}.`);
    if (unexpectedNotRun.length) console.error(`[pe-qst] Unexpected NOT_RUN: ${unexpectedNotRun.map((test) => test.samId).join(", ")}.`);
    process.exitCode = 1;
  } else {
    console.log("[pe-qst] BUILD HEALTH PASS · only PASS, mapped known defects, and accepted test-data blockers remain.");
    process.exitCode = 0;
  }
} else {
  process.exitCode = result.status ?? 1;
}
