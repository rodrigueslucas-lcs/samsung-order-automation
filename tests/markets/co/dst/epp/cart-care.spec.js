import { test } from '@playwright/test';
import { runCoEppCart } from '../../../../../flows/co/dstEppCart';

test('SAM-24938 @dst @co @epp @p2 @registered - SC+ on cart page', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runCoEppCart(browser, info, 'SAM-24938');
});
