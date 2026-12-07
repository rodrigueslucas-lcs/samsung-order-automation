import { test } from '@playwright/test';
import { runShoppingFeed } from '../../../../../flows/smb/dstShoppingFeed';

test('SAM-24872 @dst @co @base-store @p2 - Google Shopping feed links and descriptions', async ({ playwright, browser }, info) => {
  await runShoppingFeed(playwright.request, browser, info, 'CO', 'SAM-24872');
});
