import { test } from '@playwright/test';
import { trackNewClGuestOrder } from '../../../../../flows/cl/dstGuestTracking';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 900000 });

test('SAM-24829 @dst @cl @base-store @p2 @guest @destructive - Track Order', async ({ browser }, info) => {
  await trackNewClGuestOrder(browser, info);
});
