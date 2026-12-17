import { test } from '@playwright/test';
import pe from '../../../../../config/markets/pe';
import { verifyPeHomeOrder } from '../../../../../flows/pe/homeDeliveryOrder';
import { verifyDstGuestIdentity } from '../../../../../flows/smb/dstGuestRewards';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 600000 });

test('SAM-25101 @dst @pe @base-store @p2 @guest @destructive - Review the Order button on confirmation', async ({ browser }, info) => {
  const id = 'SAM-25101';
  if (process.env.DST_DIRECT_ORDER_ID !== id || process.env.ALLOW_ORDER_SUBMIT !== '1' ||
      process.env.ALLOW_PAYMENT_SUBMIT !== '1' || process.env.DST_ENVIRONMENT !== 'S2') {
    throw Error('BLOCKED: PE_REVIEW_DIRECT_S2_REQUIRED');
  }
  const config = pe.getPeConfirmationConfig({ ...process.env, PE_QST_CONFIRMATION_METHOD: 'card' });
  if (config.baseUrl.href !== 'https://stg2.shop.samsung.com/pe/') throw Error('PE_REVIEW_STORE_MISMATCH');
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    const page = await context.newPage();
    await verifyDstGuestIdentity(page, config, 'PE');
    await verifyPeHomeOrder(page, config, info, id);
  } finally { await context.close(); }
});
