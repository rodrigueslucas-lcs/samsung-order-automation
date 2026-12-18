import { test } from '@playwright/test';
import { runClEppCart } from '../../../../../flows/cl/dstEppCart';

test('SAM-24845 @dst @cl @epp @p2 - Verify Products purchased together product on cart page', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runClEppCart(browser, info, 'SAM-24845');
});
