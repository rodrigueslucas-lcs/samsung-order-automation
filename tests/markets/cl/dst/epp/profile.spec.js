import { test } from '@playwright/test';
import { runClEppProfile } from '../../../../../flows/cl/dstEppProfile';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-24837 @dst @cl @epp @p2 @destructive - Add/edit/delete addresses', async ({ browser }, info) => {
  await runClEppProfile(browser, info);
});
