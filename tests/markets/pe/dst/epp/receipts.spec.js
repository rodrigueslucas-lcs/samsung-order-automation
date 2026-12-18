import { test } from '../../../../../utils/eppTestFixtures';
import { reviewPeEppReceipt } from '../../../../../flows/pe/dstEppReceipt';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });

test('SAM-25142 @dst @pe @epp @p2 @destructive - Review the Order button on order confirmation screen', async ({ page }, info) => {
  test.setTimeout(600000);
  await reviewPeEppReceipt(page, info);
});
