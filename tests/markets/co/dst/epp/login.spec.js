import { test } from '@playwright/test';
import { runEppLogin } from '../../../../../flows/smb/dstEppLogin';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24926 @dst @co @epp @p2 @registered - Epp Login', async ({ browser }, info) => {
  await runEppLogin(browser, info, 'CO');
});
