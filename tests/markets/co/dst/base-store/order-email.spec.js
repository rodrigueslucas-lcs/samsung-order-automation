import { test } from '@playwright/test';
import { placeCoDstGuestOrder } from '../../../../../flows/co/dstGuestOrder';

// No stored identity, form recording, retries or automatic financial fallback.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 720000 });

test('SAM-24917 @dst @co @base-store @p2 @guest @destructive - Order confirmation email', async ({ browser }, info) => {
  await placeCoDstGuestOrder(browser, info, 'SAM-24917');
});
