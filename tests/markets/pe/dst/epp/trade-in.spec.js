import { test } from '@playwright/test';
import { runPeEppCart } from '../../../../../flows/pe/dstEppCart';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-25119 @dst @pe @epp @p2 - Verfiy Trade-in on cart page', async ({ browser }, info) => {
  await runPeEppCart(browser, info, 'SAM-25119');
});
