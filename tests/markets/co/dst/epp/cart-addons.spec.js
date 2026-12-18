import { test } from '@playwright/test';
import { runCoEppCart } from '../../../../../flows/co/dstEppCart';

test('SAM-24935 @dst @co @epp @p2 @registered - Verify Products purchased together product on cart page', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runCoEppCart(browser, info, 'SAM-24935');
});
