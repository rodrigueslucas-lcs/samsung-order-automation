import { test } from '@playwright/test';
import { runShoppingFeed } from '../../../../../flows/smb/dstShoppingFeed';

test('SAM-25054 @dst @pe @base-store @p2 - Google Shopping feed links and descriptions', async ({ playwright, browser }, info) => {
  await runShoppingFeed(playwright.request, browser, info, 'PE', 'SAM-25054');
});
