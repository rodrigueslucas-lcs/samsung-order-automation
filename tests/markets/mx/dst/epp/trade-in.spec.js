import { test } from '@playwright/test';
import { runMxEppTrade } from '../../../../../flows/mx/dstEppTrade';

test('SAM-25028 @dst @mx @epp @p2 @registered - Verify trade-in on cart page', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runMxEppTrade(browser, info, 'SAM-25028');
});
