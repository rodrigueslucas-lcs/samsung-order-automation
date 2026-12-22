import { test } from '@playwright/test';
import { verifyPePdpCare } from '../../../../../flows/pe/dstPdpCare';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block', trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-25071 @dst @pe @base-store @p2 @guest - Add SC+ from BC/PDP Page', async ({ page }, info) => {
  await verifyPePdpCare(page, info);
});
