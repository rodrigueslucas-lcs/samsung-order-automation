import { verifyEppFollowup } from '../../../../../flows/smb/dstEppFollowup';
import { verifyEppOrderProcess } from '../../../../../flows/smb/dstEppOrderProcess';
import { test } from '../../../../../utils/eppTestFixtures';
import { placePeEppOrder } from '../../../../../flows/pe/dstEppReceipt';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });

test('SAM-25111 @dst @pe @epp @p2 @destructive - My Orders page', async ({ page }, info) => {
  test.setTimeout(600000);
  await placePeEppOrder(page, info, 'SAM-25111');
});

test('SAM-25133 @dst @pe @epp @p2 @destructive - Validate home delivery', async ({ page }, info) => {
  test.setTimeout(600000);
  await placePeEppOrder(page, info, 'SAM-25133');
});

test('SAM-25134 @dst @pe @epp @p2 @registered @destructive - Validate store pick up delivery option is available on checkout page', async ({ page }, info) => {
  test.setTimeout(600000);
  await placePeEppOrder(page, info, 'SAM-25134');
});

test('SAM-25142 @dst @pe @epp @p2 @destructive - Review the Order button on order confirmation screen', async ({ page }, info) => {
  test.setTimeout(600000);
  await placePeEppOrder(page, info, 'SAM-25142');
});

test('SAM-25144 @dst @pe @epp @p2 @registered @destructive @backoffice - Order Process', async ({ browser, page }, info) => {
  await verifyEppOrderProcess(browser, page, info, 'PE', 'SAM-25144', placePeEppOrder);
});

test('SAM-25141 @dst @pe @epp @p2 @registered @destructive - Order confirmation email', async ({ page }, info) => {
  test.setTimeout(840000);
  await verifyEppFollowup(page, info, 'PE', 'SAM-25141', placePeEppOrder);
});

test('SAM-25143 @dst @pe @epp @p2 @registered @destructive - Track Order', async ({ page }, info) => {
  test.setTimeout(840000);
  await verifyEppFollowup(page, info, 'PE', 'SAM-25143', placePeEppOrder);
});
