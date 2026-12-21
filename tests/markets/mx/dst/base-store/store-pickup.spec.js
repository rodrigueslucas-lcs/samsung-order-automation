import { test } from '@playwright/test';
import { placeMxPickupOrder } from '../../../../../flows/mx/dstReviewOrder';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24998 @dst @mx @base-store @p2 @guest @destructive - Validate store pick up delivery option is available on checkout page', async ({ browser }, info) => {
  await placeMxPickupOrder(browser, info);
});
