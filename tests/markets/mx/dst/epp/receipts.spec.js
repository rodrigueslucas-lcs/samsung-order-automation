import { verifyEppFollowup } from '../../../../../flows/smb/dstEppFollowup';
import { verifyEppOrderProcess } from '../../../../../flows/smb/dstEppOrderProcess';
import { test } from '../../../../../utils/eppTestFixtures';
import { placeMxEppReceipt } from '../../../../../flows/mx/dstEppReceipt';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });

test('SAM-25019 @dst @mx @epp @p2 @destructive - My Orders page', async ({ page }, info) => {
  test.setTimeout(720000);
  await placeMxEppReceipt(page, info, 'SAM-25019');
});

test('SAM-25040 @dst @mx @epp @p2 @registered @destructive - Validate home delivery', async ({ page }, info) => {
  test.setTimeout(720000);
  await placeMxEppReceipt(page, info, 'SAM-25040');
});

test('SAM-25041 @dst @mx @epp @p2 @registered @destructive - Validate store pick up delivery option is available on checkout page', async ({ page }, info) => {
  test.setTimeout(720000);
  await placeMxEppReceipt(page, info, 'SAM-25041');
});

test('SAM-25047 @dst @mx @epp @p2 @destructive - Order confirmation screen', async ({ page }, info) => {
  test.setTimeout(600000);
  await placeMxEppReceipt(page, info, 'SAM-25047');
});

test('SAM-25049 @dst @mx @epp @p2 @destructive - Review the Order button on order confirmation screen', async ({ page }, info) => {
  test.setTimeout(600000);
  await placeMxEppReceipt(page, info, 'SAM-25049');
});

test('SAM-25051 @dst @mx @epp @p2 @registered @destructive @backoffice - Order Process', async ({ browser, page }, info) => {
  await verifyEppOrderProcess(browser, page, info, 'MX', 'SAM-25051', placeMxEppReceipt);
});

test('SAM-25048 @dst @mx @epp @p2 @registered @destructive - Order confirmation email', async ({ page }, info) => {
  test.setTimeout(840000);
  await verifyEppFollowup(page, info, 'MX', 'SAM-25048', placeMxEppReceipt);
});

test('SAM-25050 @dst @mx @epp @p2 @registered @destructive - Track Order', async ({ page }, info) => {
  test.setTimeout(840000);
  await verifyEppFollowup(page, info, 'MX', 'SAM-25050', placeMxEppReceipt);
});
