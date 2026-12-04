import { test } from '@playwright/test';
import { withDstGuestRewards } from '../../../../../flows/smb/dstGuestRewards';

test('SAM-24975 @dst @mx @base-store @p1 @guest - Rewards text and tooltip on Cart, Checkout and Payment', async ({ browser }, info) => {
  test.setTimeout(420000);
  await withDstGuestRewards(browser, info, 'MX', 'SAM-24975');
});
