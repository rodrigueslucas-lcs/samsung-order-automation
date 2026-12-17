import { test } from '@playwright/test';
import { runDstMobileUi } from '../../../../../flows/smb/dstMobileUi';

test('SAM-24834 @dst @cl @base-store @p2 @guest @mobile - UI validation in mobile view', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runDstMobileUi(browser, info, 'CL', 'SAM-24834');
});
