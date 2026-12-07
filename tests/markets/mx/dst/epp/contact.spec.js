import { test } from '@playwright/test';
import { runMxEppContactCase } from '../../../../../flows/smb/dstMxEppContact';

test('SAM-25034 @dst @mx @epp @p1 - Registered mandatory Contact fields', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runMxEppContactCase(browser, info);
});
