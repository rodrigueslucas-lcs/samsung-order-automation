import { test } from '@playwright/test';
import { runEppCartLogout } from '../../../../../flows/smb/dstEppCartLogout';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 1080000 });

test('SAM-25031 @dst @mx @epp @p2 @registered - Cart value when Reg user logs out', async ({ browser }, info) => {
  await runEppCartLogout(browser, info, 'MX');
});
