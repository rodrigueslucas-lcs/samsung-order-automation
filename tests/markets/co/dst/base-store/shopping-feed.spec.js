import { test } from '@playwright/test';
import { runShoppingFeed } from '../../../../../flows/smb/dstShoppingFeed';

test('SAM-24872 @dst @co @base-store @p2 - Google Shopping feed links and descriptions', async ({ playwright, browser }, info) => {
  // Allow time for one staging setup, one bounded feed read and browser parsing.
  if (process.env.DST_ENVIRONMENT === 'S2') test.setTimeout(180000);
  await runShoppingFeed(playwright.request, browser, info, 'CO', 'SAM-24872');
});
