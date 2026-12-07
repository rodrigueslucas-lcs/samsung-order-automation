import { test } from '@playwright/test';
import { runShoppingFeed } from '../../../../../flows/smb/dstShoppingFeed';

test('SAM-24783 @dst @cl @base-store @p2 - Google Shopping feed links and descriptions', async ({ playwright, browser }, info) => {
  await runShoppingFeed(playwright.request, browser, info, 'CL', 'SAM-24783');
});
