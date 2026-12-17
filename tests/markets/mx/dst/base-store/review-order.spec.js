import { test } from '@playwright/test';
import { placeMxReviewOrder } from '../../../../../flows/mx/dstReviewOrder';

// No stored identity, form recording, retries or automatic financial fallback.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-25009 @dst @mx @base-store @p2 @guest @destructive - Review the Order button on confirmation', async ({ browser }, info) => {
  await placeMxReviewOrder(browser, info);
});
