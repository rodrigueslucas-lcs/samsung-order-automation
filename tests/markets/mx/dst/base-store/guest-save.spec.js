import { test } from '@playwright/test';
import { runGuestSaveCase } from '../../../../../flows/smb/dstGuestSave';

test('SAM-24995 @dst @mx @base-store @p1 - Guest Save option is absent', async ({ browser }, info) => {
  test.setTimeout(480000);
  await runGuestSaveCase(browser, info, 'MX', 'SAM-24995');
});
