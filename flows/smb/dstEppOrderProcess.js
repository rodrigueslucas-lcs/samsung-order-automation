import { withShippingCheck } from './boShippingWindow';
import credentials from '../../utils/backofficeAdminCredentials';
import config from '../../config/markets/epp';
import attempts from '../../utils/eppOrderAttempt.cjs';
import policy from '../../utils/dstEppOrderProcess.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function verifyEppOrderProcess(browser, page, info, market, id, placeReceipt) {
  const cfg = config.getEppConfig(market);
  policy.requireOrderProcess(info, cfg, id);
  const runId = process.env.EPP_RUN_ID;
  const auth = credentials.getBackOfficeAdminCredentials();
  if (auth.environment !== 's2' || !auth.username || !auth.password) {
    throw Error('BLOCKED: DST_EPP_ORDER_PROCESS_BACKOFFICE_ACCESS_REQUIRED');
  }
  await withShippingCheck(browser, info, auth, async verify => {
    const started = Date.now();
    await placeReceipt(page, info, id);
    const window = policy.shippingWindow(
      attempts.confirmedEppOrderForRun(cfg, runId), market, runId, started, Date.now());
    const finalStatus = await verify(window);
    evidence.recordBusinessEvidence(info, { zephyrId: id, market, suite: 'DST', store: 'EPP',
      environment: 'S2', orderCode: window.orderCode, createdInThisExecution: true, finalStatus });
  });
}
