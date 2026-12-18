import { test } from '@playwright/test';
import { verifyGuestOrderProcess } from '../../../../../flows/smb/dstGuestOrderProcess';
import { placeCoDstGuestOrder } from '../../../../../flows/co/dstGuestOrder';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 1500000 });

test('SAM-24921 @dst @co @base-store @p2 @guest @destructive @backoffice - Order Process', async ({ browser }, info) => {
  await verifyGuestOrderProcess(browser, info, 'CO', placeCoDstGuestOrder);
});
