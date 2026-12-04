import { test } from '@playwright/test';
import { withDstGuestRewards } from '../../../../../flows/smb/dstGuestRewards';

test('SAM-25066 @dst @pe @base-store @p2 @guest - Rewards text and tooltip on Cart, Checkout and Payment', async ({ browser }, info) => {
  test.setTimeout(420000);
  await withDstGuestRewards(browser, info, 'PE', 'SAM-25066');
});
