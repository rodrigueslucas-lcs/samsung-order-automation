import { test } from '@playwright/test';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import { verifyClTradeUp } from '../../../../../flows/cl/dstTradeUp';

test('SAM-24802 @dst @cl @base-store @p2 - Apply Trade-up to a TV and verify its removal icon', async ({ browser }, info) => {
  test.setTimeout(360000);
  await withDstGuestScenario(browser, info, 'CL', 'SAM-24802', (page, config) =>
    verifyClTradeUp(page, config, info));
});
