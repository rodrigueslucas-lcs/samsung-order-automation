import { test } from '@playwright/test';
import { runGuestSaveCase } from '../../../../../flows/smb/dstGuestSave';

test('SAM-25088 @dst @pe @base-store @p1 - Guest Save option is absent', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runGuestSaveCase(browser, info, 'PE', 'SAM-25088');
});
