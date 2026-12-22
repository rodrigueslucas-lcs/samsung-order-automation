import { test } from '@playwright/test';
import { runClCartLogout } from '../../../../../flows/cl/dstCartLogout';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 1080000 });

test('SAM-24805 @dst @cl @base-store @p2 @registered - Cart value when Reg user logs out', async ({ browser }, info) => {
  await runClCartLogout(browser, info);
});
