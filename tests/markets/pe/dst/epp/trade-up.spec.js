import { test } from '@playwright/test';
import { runPeEppCart } from '../../../../../flows/pe/dstEppCart';

test('SAM-25121 @dst @pe @epp @p2 - Verfiy Trade-up on cart page', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runPeEppCart(browser, info, 'SAM-25121');
});
