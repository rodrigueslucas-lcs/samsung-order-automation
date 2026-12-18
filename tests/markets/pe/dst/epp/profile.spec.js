import { test } from '@playwright/test';
import { runPeEppProfile } from '../../../../../flows/pe/dstEppProfile';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-25110 @dst @pe @epp @p2 @destructive - Add/edit/delete addresses', async ({ browser }, info) => {
  await runPeEppProfile(browser, info);
});
