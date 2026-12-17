import { test } from '@playwright/test';
import pe from '../../../../../config/markets/pe';
import { verifyPeHomeOrder } from '../../../../../flows/pe/homeDeliveryOrder';
import { verifyDstGuestIdentity } from '../../../../../flows/smb/dstGuestRewards';
import safety from '../../../../../flows/smb/dstPilotSafety';

test.use({ trace:'off', video:'off', screenshot:'off' });
test.describe.configure({ retries:0, timeout:720000 });

test('SAM-25102 @dst @pe @base-store @p2 @guest @destructive - Track Order', async ({ browser }, info) => {
  await guestOrder(browser, info, 'SAM-25102');
});

test('SAM-25100 @dst @pe @base-store @p2 @guest @destructive - Order confirmation email', async ({ browser }, info) => {
  if (process.env.VALIDATE_ORDER_EMAIL !== '1') throw Error('BLOCKED: PE_ORDER_EMAIL_OPT_IN_REQUIRED');
  await guestOrder(browser, info, 'SAM-25100');
});

async function guestOrder(browser, info, id) {
  if (process.env.DST_DIRECT_ORDER_ID !== id || process.env.DST_ENVIRONMENT !== 'S2' ||
      process.env.ALLOW_ORDER_SUBMIT !== '1' || process.env.ALLOW_PAYMENT_SUBMIT !== '1') {
    throw Error('BLOCKED: PE_TRACK_DIRECT_S2_REQUIRED');
  }
  const config = pe.getPeConfirmationConfig({ ...process.env, PE_QST_CONFIRMATION_METHOD:'card' });
  if (config.environment !== 'S2' || config.baseUrl.href !== 'https://stg2.shop.samsung.com/pe/' ||
      [config.setupUrl, config.pdpUrl, config.cartUrl].some(url => url?.origin !== config.baseUrl.origin)) {
    throw Error('PE_TRACK_STORE_MISMATCH');
  }
  const context = await browser.newContext({ storageState:{ cookies:[], origins:[] }, serviceWorkers:'block' });
  try {
    const page = await context.newPage();
    const capture = page.screenshot.bind(page);
    page.screenshot = options => capture({
      ...safety.pilotScreenshotOptions(options, info),
      mask:[page.locator('input, textarea, iframe, .address-details, .address__formatted-address, [class*="customer-info"], [data-activestepname="CHECKOUT_STEP_PAYMENT"]'),
        page.getByText(/[^\s@]+@[^\s@]+/)],
    });
    await verifyDstGuestIdentity(page, config, 'PE');
    await verifyPeHomeOrder(page, config, info, id);
  } finally { await context.close(); }
}
