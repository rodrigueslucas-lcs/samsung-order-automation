import { test } from '@playwright/test';
import { verifyGuestOrderProcess } from '../../../../../flows/smb/dstGuestOrderProcess';
import { placeMxProcessOrder } from '../../../../../flows/mx/dstReviewOrder';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 1500000 });

test('SAM-25012 @dst @mx @base-store @p2 @guest @destructive @backoffice - Order Process', async ({ browser }, info) => {
  await verifyGuestOrderProcess(browser, info, 'MX', placeMxProcessOrder);
});
