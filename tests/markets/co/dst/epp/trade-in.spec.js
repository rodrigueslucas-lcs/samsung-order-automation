import { test } from '@playwright/test';
import { verifyCoEppTradeIn } from '../../../../../flows/co/dstEppTradeIn';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24937 @dst @co @epp @p2 @registered - Verify trade-in on cart page', async ({ browser }, info) => {
  await verifyCoEppTradeIn(browser, info);
});
