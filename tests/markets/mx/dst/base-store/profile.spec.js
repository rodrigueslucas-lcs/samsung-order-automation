import { test } from '@playwright/test';
import { runMxProfile } from '../../../../../flows/mx/dstBaseProfile';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-24965 @dst @mx @base-store @p2 @registered @destructive - Add/edit/delete addresses', async ({ page }, info) => {
  await runMxProfile(page, info);
});
