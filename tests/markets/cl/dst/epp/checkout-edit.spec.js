import { test } from '@playwright/test';
import { runClEppCheckoutEdit } from '../../../../../flows/cl/dstEppCheckoutEdit';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24854 @dst @cl @epp @p2 @registered @destructive - Add/Edit saved/new address on checkout page', async ({ browser }, info) => {
  await runClEppCheckoutEdit(browser, info);
});
