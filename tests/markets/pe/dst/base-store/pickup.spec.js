import { test } from '@playwright/test';
import pe from '../../../../../config/markets/pe';
import pickup from '../../../../../utils/peGuestPickup.cjs';
import desktop from '../../../../../utils/desktopViewport.cjs';
import { verifyPePickupOrder } from '../../../../../flows/pe/homeDeliveryOrder';
import { verifyDstGuestIdentity } from '../../../../../flows/smb/dstGuestRewards';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 600000 });

test('SAM-25091 @dst @pe @base-store @p2 @guest @destructive - Validate store pick up delivery option is available on checkout page', async ({ browser }, info) => {
  const config = pe.getPeConfirmationConfig({ ...process.env, PE_QST_CONFIRMATION_METHOD: 'card' });
  pickup.assertDirect(config, info);
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
    ...desktop.desktopOptions({ width: 1280, height: 720 }),
  });
  try {
    const page = await context.newPage();
    await verifyDstGuestIdentity(page, config, 'PE');
    await verifyPePickupOrder(page, config, info);
  } finally { await context.close(); }
});
