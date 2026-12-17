import { test } from '@playwright/test';
import { placeMxEmailOrder } from '../../../../../flows/mx/dstReviewOrder';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 840000 });

test('SAM-25008 @dst @mx @base-store @p2 @guest @destructive - Order confirmation email', async ({ browser }, info) => {
  await placeMxEmailOrder(browser, info);
});
