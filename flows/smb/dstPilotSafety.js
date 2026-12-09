const { evidence, isFinancialSubmission } = require('../../utils/dstPilot.cjs');
const { recordBusinessEvidence } = require('../../reporting/evidence/evidenceContext');
const path = require('node:path');

function pilotScreenshotOptions(options, testInfo) {
  if (!options?.path || !/^evidence\/screenshots\/[^/]+\.png$/.test(String(options.path).replace(/\\/g, '/'))) return options;
  return { ...options, path: testInfo.outputPath('business-screenshots', path.basename(options.path)) };
}

async function installPilotSafety(page, testInfo, id, environment, { suite = 'DST', market } = {}) {
  if (!['DST', 'QST'].includes(suite)) throw new Error('READ_ONLY_SEARCH_SUITE_INVALID');
  if (suite === 'QST' && !['CO','CL'].includes(market)) throw new Error('READ_ONLY_SEARCH_MARKET_INVALID');
  recordBusinessEvidence(testInfo, suite === 'DST' ? evidence(id, environment) : { suite, market, store: 'BASE_STORE', environment, zephyrId: id, businessWritesPerformed: false });
  // Legacy BasePage helpers write fixed screenshot names. Isolate only those
  // calls for this pilot page so previous QST/legacy artifacts remain intact.
  const screenshot = page.screenshot.bind(page);
  page.screenshot = options => screenshot(pilotScreenshotOptions(options, testInfo));
  testInfo.annotations.push({ type: 'official-definition-source', description: 'Offline operator-supplied Zephyr fields are cross-referenced in governance/dst-phase2-definitions.json. Historic export PASS is not runtime evidence.' });
  const guard = async route => {
    const request = route.request();
    if (isFinancialSubmission(request.method(), request.url())) {
      await route.abort('blockedbyclient');
      throw new Error('DST_PILOT_FINANCIAL_SUBMISSION_FORBIDDEN');
    }
    await route.fallback();
  };
  await page.context().route('**/*', guard);
  // BC already owns a page route; current-page guard must precede it too.
  await page.route('**/*', guard);
  // A borrowed CDP context outlives this pilot. Callers can remove only their
  // own guard without touching routes belonging to other lanes/executions.
  return async () => {
    try { await page.unroute('**/*', guard); }
    finally { await page.context().unroute('**/*', guard); }
  };
}

module.exports = { installPilotSafety, pilotScreenshotOptions };
