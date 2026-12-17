import { test } from '@playwright/test';
import { runClGuestOrder } from '../../../../../flows/cl/clGuestDeliveryOrder';

test.use({ trace:'off', screenshot:'off', video:'off' });
test.describe.configure({ retries:0, timeout:900000 });

test('SAM-24828 @dst @cl @base-store @p2 @guest @destructive - Give us your opinion on order confirmation', async ({ browser }, info) => {
  await runClGuestOrder(browser, info, 'SAM-24828');
});
