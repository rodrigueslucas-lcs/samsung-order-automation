import { test } from '@playwright/test';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import { verifyCartAddon } from '../../../../../flows/smb/dstCartAddons';

test('SAM-24979 @dst @mx @base-store @p2 - Add a product purchased together from the guest cart', async ({ browser }, info) => {
  test.setTimeout(300000);
  await withDstGuestScenario(browser, info, 'MX', 'SAM-24979', (page, config) =>
    verifyCartAddon(page, config, info, 'MX'));
});
