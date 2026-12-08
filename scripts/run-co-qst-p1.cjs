const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const reusePlan = require("../governance/co-qst-plan.json");
const { testTitles } = require("../utils/qstS1Implementation");
const { buildMxQstRuntimeSummary, writeRuntimeSummary } = require("../utils/mxQstRuntimeSummary.cjs");
const { getCoQstConfig } = require("../config/markets/co");
const knownDefectRegistry = require("../governance/known-defects.json");
const { evaluateCoCampaignExit } = require("./co-qst-exit-policy.cjs");

const listOnly = process.argv.includes("--list");
const targetEnvironment = String(process.env.CO_QST_ENVIRONMENT || process.env.ENVIRONMENT || "S2").toUpperCase();
if (!["S1", "S2"].includes(targetEnvironment)) throw new Error(`Unsupported CO QST environment: ${targetEnvironment}.`);

const configEnv = {
  ...process.env,
  CO_QST_ENVIRONMENT: targetEnvironment,
  CO_STOREFRONT_URL: process.env.CO_STOREFRONT_URL || (targetEnvironment === "S2"
    ? "https://stg2.shop.samsung.com/co/"
    : "https://stg.shop.samsung.com/co/"),
};
const config = getCoQstConfig(configEnv);
const environmentLabel = config.environmentLabel;
const root = path.resolve("tests/markets/co/qst/base-store");
const playwrightCli = path.resolve("node_modules/@playwright/test/cli.js");
const artifactDir = path.resolve(process.env.CO_QST_ARTIFACT_DIR || process.env.MX_QST_ARTIFACT_DIR || "test-results/jenkins/co-qst");
const reportFile = path.join(artifactDir, "results.json");
const sessionReportFile = path.join(artifactDir, "session-results.json");
const registeredReportFile = path.join(artifactDir, "registered-results.json");
const storefrontReportFile = path.join(artifactDir, "storefront-results.json");
const runtimeSummaryFile = path.join(artifactDir, "runtime-summary.json");
const allureResultsDir = path.join(artifactDir, "allure-results");
const executiveDir = path.join(artifactDir, "executive");
const playwrightReportDir = path.join(artifactDir, "playwright-report");

const CO_BASE_P1_IDS = Object.freeze(
  Object.entries(reusePlan.cases)
    .filter(([id, value]) => value.store === "BS" && require('../utils/qstImplementationInventory.cjs').currentQstIds('CO','BASE_STORE').includes(id))
    .map(([id]) => id)
    .sort()
);
if (CO_BASE_P1_IDS.length !== 28) {
  throw new Error(`CO Base Store P1 inventory drift: expected 28 current official IDs, found ${CO_BASE_P1_IDS.length}. Historical SAM-24806 belongs to CL.`);
}
const officialSet = new Set(CO_BASE_P1_IDS);
const requestedTargetIds = String(process.env.CO_QST_TARGET_IDS || "")
  .split(",")
  .map((value) => value.trim().toUpperCase())
  .filter(Boolean);
const unknownTargetIds = requestedTargetIds.filter((id) => !officialSet.has(id));
if (unknownTargetIds.length) throw new Error(`Unknown CO_QST_TARGET_IDS: ${unknownTargetIds.join(", ")}.`);
const executionIds = requestedTargetIds.length ? requestedTargetIds : CO_BASE_P1_IDS;
process.env.CO_QST_TARGET_IDS = requestedTargetIds.join(",");
configEnv.CO_QST_TARGET_IDS = requestedTargetIds.join(",");
configEnv.CO_QST_FULL_P1_COUNT = String(CO_BASE_P1_IDS.length);

function grepPattern(ids) {
  return `(?:${ids.join("|")})\\b`;
}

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
const missingIds = CO_BASE_P1_IDS.filter((id) => !representedIds.has(id));
const explicitNotRunIds = officialTitles
  .filter((title) => /@not-run\b/i.test(title))
  .map((title) => title.match(/SAM-\d+/)?.[0])
  .filter(Boolean);
const duplicateIds = CO_BASE_P1_IDS.filter((id) => implementedTitles.filter((title) => title.includes(id)).length > 1);

const registeredIds = implementedTitles
  .filter((title) => /@registered\b/i.test(title))
  .map((title) => title.match(/SAM-\d+/)?.[0])
  .filter((id) => id && executionIds.includes(id));
const sessionGateIds = ["SAM-24873", "SAM-24874"].filter((id) => registeredIds.includes(id));
const remainingRegisteredIds = registeredIds.filter((id) => !sessionGateIds.includes(id));
const guestAndSafeIds = executionIds.filter((id) => !registeredIds.includes(id));
const campaignLabel = `Samsung CO ${targetEnvironment} · Base Store P1`;

console.log("\n============================================================");
console.log(` ${campaignLabel.toUpperCase()}`);
console.log(" SINGLE CAMPAIGN · AUTHENTICATED-FIRST EXECUTION");
console.log("============================================================");
console.log(`[co-qst] Official scope: ${CO_BASE_P1_IDS.length} TCs · executable: ${implementedIds.size}/${CO_BASE_P1_IDS.length}.`);
if (requestedTargetIds.length) console.log(`[co-qst] Targeted campaign: ${executionIds.join(", ")}.`);
if (registeredIds.length) console.log(`[co-qst] Priority order: ${registeredIds.length} authenticated TC(s) first, then ${guestAndSafeIds.length} remaining TC(s).`);
console.log(`[co-qst] Coverage: ${representedIds.size}/${CO_BASE_P1_IDS.length} represented · NOT_RUN: ${explicitNotRunIds.join(", ") || "none"}.`);
console.log("============================================================\n");
if (missingIds.length) {
  console.error(`[co-qst] Missing canonical implementations: ${missingIds.join(", ")}`);
  process.exit(1);
}
if (duplicateIds.length) {
  console.error(`[co-qst] Duplicate official CO IDs detected: ${duplicateIds.join(", ")}`);
  process.exit(1);
}

function buildArgs(ids, outputDir, list = false) {
  const args = [
    playwrightCli, "test", "tests/markets/co/qst/base-store",
    "--project=chromium", "--workers=1", "--retries=0",
    "--grep", grepPattern(ids),
    "--output", outputDir,
  ];
  if (list) args.push("--list", "--reporter=list");
  else if (process.env.MX_QST_HEADLESS !== "1") args.splice(4, 0, "--headed");
  return args;
}

if (listOnly) {
  const listed = spawnSync(process.execPath, buildArgs(executionIds, path.join(artifactDir, "playwright"), true), {
    env: configEnv,
    stdio: "inherit",
  });
  process.exit(listed.status ?? 1);
}

for (const target of [
  reportFile,
  sessionReportFile,
  registeredReportFile,
  storefrontReportFile,
  runtimeSummaryFile,
  path.join(artifactDir, "playwright"),
  path.join(artifactDir, "playwright-session"),
  path.join(artifactDir, "playwright-registered"),
  playwrightReportDir,
  path.join(artifactDir, "evidence"),
  allureResultsDir,
  path.join(artifactDir, "allure-report"),
  executiveDir,
]) fs.rmSync(target, { recursive: true, force: true });

const executionEnv = {
  ...configEnv,
  TEST_ENV: environmentLabel,
  TEST_MARKET: "CO",
  TEST_STORE: "BASE_STORE",
  TEST_SUITE: "P1/QST",
  CO_QST_ENVIRONMENT: targetEnvironment,
  CO_QST_TARGET_IDS: requestedTargetIds.join(","),
  CO_QST_FULL_P1_COUNT: String(CO_BASE_P1_IDS.length),
  CO_STOREFRONT_URL: config.baseUrl.href,
  SMB_EVIDENCE_DIR: path.join(artifactDir, "evidence"),
  ENABLE_ALLURE: process.env.ENABLE_ALLURE || "0",
  ALLURE_RESULTS_DIR: allureResultsDir,
  PW_TRACE: process.env.PW_TRACE ?? (process.env.CI ? "1" : "0"),
  ALLOW_PAYMENT_SUBMIT: process.env.ALLOW_PAYMENT_SUBMIT ?? "1",
  ALLOW_PROFILE_WRITE: process.env.ALLOW_PROFILE_WRITE ?? "1",
  BACKOFFICE_ENV: targetEnvironment.toLowerCase(),
};

const titles = Object.fromEntries(implementedTitles.map((title) => [title.match(/SAM-\d+/)?.[0], title]));
const phaseReports = [];
const phaseOutcomes = [];
let result = { status: 0 };
let registeredPhaseFailed = false;
let sessionGateFailed = false;

function readPhaseReport(reportPath, label, htmlDir) {
  if (!fs.existsSync(reportPath)) return null;
  const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
  phaseReports.push({ report, label, htmlDir });
  return report;
}

function runPhase({ label, ids, reportPath, outputDir, htmlDir, evidenceDir }) {
  if (!ids.length) return { status: 0, report: null };
  console.log(`\n[co-qst] ${campaignLabel} · ${label} · ${ids.length} TC(s)`);
  const phaseEnv = {
    ...executionEnv,
    PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath,
    PLAYWRIGHT_HTML_OUTPUT_DIR: htmlDir,
    SMB_EVIDENCE_DIR: evidenceDir,
    ENABLE_ALLURE: executionEnv.ENABLE_ALLURE,
    ALLURE_RESULTS_DIR: allureResultsDir,
  };
  const phaseResult = spawnSync(process.execPath, buildArgs(ids, outputDir), {
    env: phaseEnv,
    stdio: "inherit",
  });
  const outcome = { status: phaseResult.status ?? 1, error: phaseResult.error,
    signal: phaseResult.signal, report: readPhaseReport(reportPath, label, htmlDir) };
  phaseOutcomes.push(outcome);
  return outcome;
}

function writePlaywrightReportHub() {
  if (!phaseReports.length) return;
  fs.mkdirSync(playwrightReportDir, { recursive: true });
  const rows = phaseReports.map(({ report, label, htmlDir }) => {
    const stats = report.stats || {};
    const relative = path.relative(playwrightReportDir, path.join(htmlDir, "index.html")).replaceAll("\\", "/");
    return `<tr><td>${label}</td><td>${stats.expected ?? 0}</td><td>${stats.unexpected ?? 0}</td><td>${stats.skipped ?? 0}</td><td><a href="${relative}">Open evidence</a></td></tr>`;
  }).join("\n");
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${campaignLabel} · Playwright</title><style>body{font-family:Segoe UI,Arial,sans-serif;margin:0;background:#f5f7fb;color:#111827}.hero{background:#101828;color:white;padding:28px 34px}.hero h1{margin:0;font-size:26px}.hero p{margin:8px 0 0;color:#cdd5df}.wrap{max-width:1100px;margin:auto;padding:28px}.card{background:white;border:1px solid #e5e7eb;border-radius:14px;padding:18px;margin-bottom:18px}.meta{color:#667085}table{width:100%;border-collapse:collapse;background:white;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden}th,td{padding:12px 14px;border-bottom:1px solid #e5e7eb;text-align:left}th{background:#f9fafb}a{color:#175cd3;font-weight:600;text-decoration:none}</style></head><body><div class="hero"><h1>${campaignLabel}</h1><p>Single Base Store campaign · ${CO_BASE_P1_IDS.length} official TCs · authenticated-first execution</p></div><div class="wrap"><div class="card"><strong>Unified execution</strong><div class="meta">The blocks below are internal ordering only. Results are merged into one campaign, one runtime summary, one Executive Dashboard and one Jenkins result.</div></div><table><thead><tr><th>Internal execution block</th><th>Passed</th><th>Failed</th><th>Skipped</th><th>Detailed evidence</th></tr></thead><tbody>${rows}</tbody></table></div></body></html>`;
  fs.writeFileSync(path.join(playwrightReportDir, "index.html"), html);
}

if (sessionGateIds.length) {
  const session = runPhase({
    label: "Authenticated validation",
    ids: sessionGateIds,
    reportPath: sessionReportFile,
    outputDir: path.join(artifactDir, "playwright-session"),
    htmlDir: path.join(playwrightReportDir, "session"),
    evidenceDir: path.join(artifactDir, "evidence", "session"),
  });

  if (session.report) {
    const sessionSummary = buildMxQstRuntimeSummary(session.report, {
      officialIds: sessionGateIds,
      titles,
      market: "CO",
      store: "BASE_STORE",
      environment: environmentLabel,
      suite: "P1/QST SESSION GATE",
    });
    const sessionHealthy = sessionSummary.summary.passed === sessionGateIds.length
      && sessionSummary.summary.failed === 0
      && sessionSummary.summary.blocked === 0
      && sessionSummary.summary.notRun === 0;
    console.log(`[co-qst] Authenticated validation: Passed=${sessionSummary.summary.passed}/${sessionGateIds.length} Failed=${sessionSummary.summary.failed} Blocked=${sessionSummary.summary.blocked} NotRun=${sessionSummary.summary.notRun}`);
    if (!sessionHealthy) result.status = session.status || 1;
  } else {
    result.status = session.status || 1;
  }

  if (result.status !== 0) {
    sessionGateFailed = true;
    console.error("[co-qst] Authenticated validation failed. Remaining registered and guest/safe TCs will not run.");
  }
}

if (result.status === 0 && remainingRegisteredIds.length) {
  const registered = runPhase({
    label: "Registered coverage",
    ids: remainingRegisteredIds,
    reportPath: registeredReportFile,
    outputDir: path.join(artifactDir, "playwright-registered"),
    htmlDir: path.join(playwrightReportDir, "registered"),
    evidenceDir: path.join(artifactDir, "evidence", "registered"),
  });
  if (registered.status !== 0) registeredPhaseFailed = true;
}

if (result.status === 0 && guestAndSafeIds.length) {
  const storefront = runPhase({
    label: "Remaining Base Store coverage",
    ids: guestAndSafeIds,
    reportPath: storefrontReportFile,
    outputDir: path.join(artifactDir, "playwright"),
    htmlDir: path.join(playwrightReportDir, "storefront"),
    evidenceDir: path.join(artifactDir, "evidence", "storefront"),
  });
  result.status = storefront.status;
}

if (phaseReports.length) {
  const baseReport = phaseReports[phaseReports.length - 1].report;
  const mergedReport = {
    ...baseReport,
    suites: phaseReports.flatMap(({ report }) => report.suites || []),
    errors: phaseReports.flatMap(({ report }) => report.errors || []),
  };
  fs.writeFileSync(reportFile, JSON.stringify(mergedReport, null, 2));
  writePlaywrightReportHub();
}

if (registeredPhaseFailed && result.status === 0) result.status = 1;

if (fs.existsSync(reportFile)) {
  const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
  const runtimeSummary = buildMxQstRuntimeSummary(report, {
    officialIds: CO_BASE_P1_IDS,
    titles,
    market: "CO",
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
  if (executive.status !== 0) console.error("[co-qst] Executive dashboard generation failed; raw runtime summary was preserved.");
  if (executive.status === 0) {
    const annotated = spawnSync(process.execPath, [path.resolve("scripts/annotate-known-defects-dashboard.cjs"), artifactDir], {
      stdio: "inherit", env: executionEnv,
    });
    if (annotated.status !== 0) console.error("[co-qst] Known-defect annotation failed; raw runtime summary was preserved.");
  }

  console.log("\n============================================================");
  console.log(` ${campaignLabel.toUpperCase()} · FINAL RESULT`);
  console.log("============================================================");
  console.log(` Official : ${runtimeSummary.summary.official}`);
  console.log(` Executed : ${runtimeSummary.summary.executed}`);
  console.log(` Passed   : ${runtimeSummary.summary.passed}`);
  console.log(` Failed   : ${runtimeSummary.summary.failed}`);
  console.log(` Blocked  : ${runtimeSummary.summary.blocked}`);
  console.log(` NotRun   : ${runtimeSummary.summary.notRun}`);
  console.log(" Reports  : Executive Dashboard · Playwright · Allure");
  console.log("============================================================");

  const policy = evaluateCoCampaignExit({ runtime: runtimeSummary, report, phases: phaseOutcomes,
    registry: knownDefectRegistry, targeted: requestedTargetIds.length > 0, sessionGateFailed });
  if (policy.knownDefectIds.length) {
    console.log(`[co-qst] Non-gating known defects (proven signature): ${policy.knownDefectIds.join(", ")}. Technical FAIL evidence is preserved.`);
  }
  process.exitCode = policy.exitCode;
} else {
  process.exitCode = result.status || 1;
}
