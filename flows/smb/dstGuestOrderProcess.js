import { withShippingCheck } from './boShippingWindow';
import credentials from '../../utils/backofficeAdminCredentials';
import policy from '../../utils/dstGuestOrderProcess.cjs';
import evidence from '../../reporting/evidence/evidenceContext';
import BackOfficeCronJobsPage from '../../pages/BackOfficeCronJobsPage';
import shipping from '../../utils/boShippingWindow.cjs';

export async function verifyGuestOrderProcess(browser, info, market, placeOrder) {
  const id = policy.requireRun(market, info);
  const auth = credentials.getBackOfficeAdminCredentials();
  const advance = policy.mxJobRunner(market, info, async (context, orderCode, code) => {
    await testJob(context, info, orderCode, code);
  });
  await withShippingCheck(browser, info, auth, async verify => {
    const check = policy.receiptCheck(market, verify);
    await placeOrder(browser, info, id, check.confirmed);
    evidence.recordBusinessEvidence(info, {
      zephyrId: id, market, suite: 'DST', store: 'BASE_STORE', environment: 'S2',
      createdInThisExecution: true, ...check.result(),
    });
  }, advance);
}

async function testJob(context, info, orderCode, code) {
  const page = await context.newPage();
  try {
    const url = shipping.s2;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (new URL(page.url()).origin !== new URL(url).origin) throw Error('ORDER_PROCESS_ADMIN_ORIGIN_CHANGED');
    const jobs = new BackOfficeCronJobsPage(page, { url });
    await jobs.expectPerspective('admin');
    await jobs.openCronJobs();
    const { state } = await jobs.openCronJobByCode(code);
    if (state.status !== 'RUNNING' && state.status !== 'FINISHED') throw Error('ORDER_PROCESS_UNKNOWN_JOB_STATE');
    const started = state.status === 'FINISHED';
    if (started) await jobs.runCronJob();
    const after = await jobs.waitForCronJobCompletion(code, {
      previousLabel: state.label, executionConfirmed: true,
    });
    await info.attach('S2 BackOffice MX CronJob', {
      body: JSON.stringify({ orderCode, code, started, status: after.status, result: after.result }),
      contentType: 'application/json',
    });
  } finally {
    await page.close();
  }
}
