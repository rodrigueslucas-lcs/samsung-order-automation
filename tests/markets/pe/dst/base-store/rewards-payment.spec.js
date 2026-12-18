import { test } from '@playwright/test';
import { runPeRewardsPayment } from '../../../../../flows/pe/dstRewardsPayment';

test.use({ trace: 'off', video: 'off', screenshot: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 600000 });

test('SAM-25098 @dst @pe @base-store @p2 @registered @destructive - Payment using Rewards', async ({ page }, info) => {
  await runPeRewardsPayment(page, info);
});
