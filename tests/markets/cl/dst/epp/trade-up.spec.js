import { test } from '@playwright/test';
import { runClEppCart } from '../../../../../flows/cl/dstEppCart';

test('SAM-24846 @dst @cl @epp @p2 - Verify Trade-up cart page', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runClEppCart(browser, info, 'SAM-24846');
});
