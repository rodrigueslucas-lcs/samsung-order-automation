import { test } from '@playwright/test';
import { runClEppCart } from '../../../../../flows/cl/dstEppCart';

test('SAM-24847 @dst @cl @epp @p2 - Verfiy Trade-in on cart page', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runClEppCart(browser, info, 'SAM-24847');
});
