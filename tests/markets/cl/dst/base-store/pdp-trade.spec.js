import { test } from '@playwright/test';
import { verifyClPdpTrade } from '../../../../../flows/cl/dstPdpTrade';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24800 @dst @cl @base-store @p2 @guest @preqa2 - Add Recycle & Save (Trade-in) from BC/PDP page', async ({}, info) => {
  await verifyClPdpTrade(info);
});
