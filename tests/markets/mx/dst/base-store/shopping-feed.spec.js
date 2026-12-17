import { test } from '@playwright/test';
import { runShoppingFeed } from '../../../../../flows/smb/dstShoppingFeed';

test('SAM-24961 @dst @mx @base-store @p2 - Google Shopping feed links and descriptions', async ({ playwright, browser }, info) => {
  test.setTimeout(150000);
  await runShoppingFeed(playwright.request, browser, info, 'MX', 'SAM-24961');
});
