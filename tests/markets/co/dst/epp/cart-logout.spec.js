import { test } from '@playwright/test';
import { runCoEppCartLogout } from '../../../../../flows/co/dstEppCartLogout';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 1080000 });

test('SAM-24939 @dst @co @epp @p2 @registered - Cart value when Reg user logs out', async ({ browser }, info) => {
  await runCoEppCartLogout(browser, info);
});
