import { test } from '@playwright/test';
import { placeMxConfirmationOrder } from '../../../../../flows/mx/dstReviewOrder';

// Dedicated DST execution. The order must originate in this guest context.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-25007 @dst @mx @base-store @p2 @guest @destructive - Order confirmation screen', async ({ browser }, info) => {
  await placeMxConfirmationOrder(browser, info);
});
