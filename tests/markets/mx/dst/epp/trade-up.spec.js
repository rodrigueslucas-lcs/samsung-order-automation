import { test } from '@playwright/test';
import { runMxEppTrade } from '../../../../../flows/mx/dstEppTrade';

test('SAM-25027 @dst @mx @epp @p2 @registered - Verify trade-up cart page', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runMxEppTrade(browser, info, 'SAM-25027');
});
