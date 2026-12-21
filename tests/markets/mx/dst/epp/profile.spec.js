import { test } from '@playwright/test';
import { runMxEppProfile } from '../../../../../flows/mx/dstEppProfile';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-25018 @dst @mx @epp @p2 @registered @destructive - Add/edit/delete addresses', async ({ browser }, info) => {
  await runMxEppProfile(browser, info);
});
