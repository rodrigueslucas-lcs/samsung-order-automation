import { test } from '@playwright/test';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import { verifyCartAddon } from '../../../../../flows/smb/dstCartAddons';

test('SAM-24799 @dst @cl @base-store @p2 - Add a product purchased together from the guest cart', async ({ browser }, info) => {
  test.setTimeout(300000);
  await withDstGuestScenario(browser, info, 'CL', 'SAM-24799', (page, config) =>
    verifyCartAddon(page, config, info, 'CL'));
});
