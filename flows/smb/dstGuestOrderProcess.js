import { withShippingCheck } from './boShippingWindow';
import credentials from '../../utils/backofficeAdminCredentials';
import policy from '../../utils/dstGuestOrderProcess.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function verifyGuestOrderProcess(browser, info, market, placeOrder) {
  const id = policy.requireRun(market, info);
  const auth = credentials.getBackOfficeAdminCredentials();
  await withShippingCheck(browser, info, auth, async verify => {
    const check = policy.receiptCheck(market, verify);
    await placeOrder(browser, info, id, check.confirmed);
    evidence.recordBusinessEvidence(info, {
      zephyrId: id, market, suite: 'DST', store: 'BASE_STORE', environment: 'S2',
      createdInThisExecution: true, ...check.result(),
    });
  });
}
