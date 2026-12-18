import { test } from '@playwright/test';
import { placeCoDstGuestOrder } from '../../../../../flows/co/dstGuestOrder';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24908 @dst @co @base-store @p2 @guest @destructive - Validate store pick up delivery option is available on checkout page', async ({ browser }, info) => {
  await placeCoDstGuestOrder(browser, info, 'SAM-24908');
});
