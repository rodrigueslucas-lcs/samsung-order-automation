import { test } from '@playwright/test';
import { runCoProfile } from '../../../../../flows/co/dstBaseProfile';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-24876 @dst @co @base-store @p2 @registered @destructive - Add/edit/delete addresses', async ({ page }, info) => {
  await runCoProfile(page, info);
});
