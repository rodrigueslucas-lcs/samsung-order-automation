import { test } from '@playwright/test';
import { runPeEppCart } from '../../../../../flows/pe/dstEppCart';

test('SAM-25118 @dst @pe @epp @p2 - Verify Products purchased together product on cart page', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runPeEppCart(browser, info, 'SAM-25118');
});
