import { verifyEppFollowup } from '../../../../../flows/smb/dstEppFollowup';
import { verifyEppOrderProcess } from '../../../../../flows/smb/dstEppOrderProcess';
import { test } from '../../../../../utils/eppTestFixtures';
import { runClEppReceipt } from '../../../../../flows/cl/dstEppReceipt';

test.use({ trace: 'off', video: 'off', screenshot: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 600000 });

test('SAM-24838 @dst @cl @epp @p2 @registered @destructive - My Orders page', async ({ page }, info) => {
  await runClEppReceipt(page, info, 'SAM-24838');
});

test('SAM-24859 @dst @cl @epp @p2 @registered @destructive - Validate home delivery', async ({ page }, info) => {
  await runClEppReceipt(page, info, 'SAM-24859');
});

test('SAM-24861 @dst @cl @epp @p2 @registered @destructive - Validate store pick up delivery option is available on checkout page', async ({ page }, info) => {
  await runClEppReceipt(page, info, 'SAM-24861');
});

test('SAM-24868 @dst @cl @epp @p2 @registered @destructive - Review the Order button on order confirmation screen', async ({ page }, info) => {
  await runClEppReceipt(page, info, 'SAM-24868');
});

test('SAM-24870 @dst @cl @epp @p2 @registered @destructive @backoffice - Order Process', async ({ browser, page }, info) => {
  await verifyEppOrderProcess(browser, page, info, 'CL', 'SAM-24870', runClEppReceipt);
});

test('SAM-24867 @dst @cl @epp @p2 @registered @destructive - Order confirmation email', async ({ page }, info) => {
  test.setTimeout(840000);
  await verifyEppFollowup(page, info, 'CL', 'SAM-24867', runClEppReceipt);
});

test('SAM-24869 @dst @cl @epp @p2 @registered @destructive - Track Order', async ({ page }, info) => {
  test.setTimeout(840000);
  await verifyEppFollowup(page, info, 'CL', 'SAM-24869', runClEppReceipt);
});
