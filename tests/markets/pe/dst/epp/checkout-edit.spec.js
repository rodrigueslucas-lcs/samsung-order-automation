import { test } from '@playwright/test';
import { runPeEppCheckoutEdit } from '../../../../../flows/pe/dstEppCheckoutEdit';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-25128 @dst @pe @epp @p2 @registered @destructive - Add/Edit saved/new address on checkout page', async ({ browser }, info) => {
  await runPeEppCheckoutEdit(browser, info);
});
