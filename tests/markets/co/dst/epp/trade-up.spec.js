import { test } from '@playwright/test';
import { runCoEppCart } from '../../../../../flows/co/dstEppCart';

test('SAM-24936 @dst @co @epp @p2 @registered - Verify trade-up cart page', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runCoEppCart(browser, info, 'SAM-24936');
});
