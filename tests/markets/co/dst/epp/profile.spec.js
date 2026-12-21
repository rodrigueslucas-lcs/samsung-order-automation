import { test } from '@playwright/test';
import { runCoEppProfile } from '../../../../../flows/co/dstEppProfile';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-24927 @dst @co @epp @p2 @registered @destructive - Add/edit/delete addresses', async ({ browser }, info) => {
  await runCoEppProfile(browser, info);
});
