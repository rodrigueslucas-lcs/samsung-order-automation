import { test } from '@playwright/test';
import { verifyClPdpService } from '../../../../../flows/cl/dstPdpServices';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-24801 @dst @cl @base-store @p2 @guest @preqa2 - Add SC+ from BC/PDP Page', async ({}, info) => {
  await verifyClPdpService(info);
});
