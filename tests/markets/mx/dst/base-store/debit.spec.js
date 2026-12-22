import { test } from '@playwright/test';
import { placeMxDebitOrder } from '../../../../../flows/mx/dstReviewOrder';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-25003 @dst @mx @base-store @p2 @guest @destructive - Payment using Debit card', async ({ browser }, info) => {
  await placeMxDebitOrder(browser, info);
});
