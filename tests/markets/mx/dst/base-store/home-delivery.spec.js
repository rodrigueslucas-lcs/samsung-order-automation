import { test } from '@playwright/test';
import { placeMxHomeDeliveryOrder } from '../../../../../flows/mx/dstReviewOrder';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24997 @dst @mx @base-store @p2 @guest @destructive - Validate home delivery', async ({ browser }, info) => {
  await placeMxHomeDeliveryOrder(browser, info);
});
