const { buildCycleReport } = require("../utils/officialSmbInventory");
if (!process.argv.includes('--historical-template')) {
  const report = require('../utils/qstImplementationInventory.cjs').buildCurrentQstReport();
  if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('CURRENT QST/P1: 143 unique; DST expansion P2: 218; SAM-25030 unassigned.');
    for (const g of report.groups) {
      console.log(`${g.market} ${g.store}: official=${g.official} active=${g.active} IMPLEMENTED=${g.static.IMPLEMENTED} PARTIAL=${g.static.PARTIAL} NOT_IMPLEMENTED=${g.static.NOT_IMPLEMENTED} EXCLUDED_LOCAL=${g.static.EXCLUDED_LOCAL}`);
      console.log('Historical Jenkins (older revisions): ' + JSON.stringify(g.historical));
      console.log('Current revision runtime: ' + JSON.stringify(g.current));
    }
    console.log('This read-only status command does not execute discovery, E2E or Jenkins builds. --historical-template preserves the previous 144-row template report.');
  }
  process.exit(0);
}

const report = buildCycleReport();
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log(`Official SMB priority source: ${report.sourceStatus}`);
if (report.blocker) console.log(`BLOCKER: ${report.blocker}`);
for (const [market, contexts] of Object.entries(report.markets)) {
  for (const [context, value] of Object.entries(contexts)) {
    console.log(`\n${market} ${context.replace("_", " ")}`);
    console.log(`Official=${value.official} P1/QST=${value.qst} P2=${value.p2} DST=${value.dst}`);
    console.log(`P1 coverage: full=${value.full} partial=${value.partial} missing=${value.missing}`);
    console.log(`P1 implementation: implemented=${value.implemented} not-implemented=${value.notImplemented}`);
    console.log(`P1 runtime: PASS=${value.runtimePass} FAIL=${value.runtimeFail} BLOCKED=${value.blocked} NOT_APPLICABLE=${value.notApplicable} NOT_RUN=${value.notRun}`);
    console.log(`Pending: Staging=${value.pendingStaging} EPP-context=${value.pendingEpp}`);
  }
}
console.log(`\nSMB OVERALL Official=${report.aggregate.official} P1/QST=${report.aggregate.qst} P2=${report.aggregate.p2} DST=${report.aggregate.dst}`);
