import { withShippingCheck } from '../smb/boShippingWindow';
import { verifyPeHomeOrder } from './homeDeliveryOrder';
import pe from '../../config/markets/pe';
import guards from '../../utils/destructiveGuards';
import desktop from '../../utils/desktopViewport.cjs';

export async function verifyPeOrderProcess(browser, info, credentials) {
  const id = 'SAM-25104';
  if (!info.title.startsWith(id + ' ') || info.retry || info.repeatEachIndex ||
      process.env.PE_QST_ENVIRONMENT !== 'S2' || process.env.TEST_MARKET !== 'PE' ||
      process.env.TEST_STORE !== 'BASE_STORE' || process.env.TEST_SUITE !== 'P1/QST') {
    throw Error('PE_ORDER_PROCESS_SINGLE_S2_REQUIRED');
  }
  guards.requireOptIn('ALLOW_ORDER_SUBMIT', 'PE Order Process');
  guards.requirePaymentSubmitOptIn();
  const config = pe.getPeConfirmationConfig({ ...process.env, PE_QST_CONFIRMATION_METHOD:'card' });
  if (config.environment !== 'S2' || config.baseUrl.href !== 'https://stg2.shop.samsung.com/pe/') {
    throw Error('PE_ORDER_PROCESS_SINGLE_S2_REQUIRED');
  }
  await withShippingCheck(browser, info, credentials, async verify => {
    const guest = await browser.newContext({
      storageState:{ cookies:[], origins:[] }, serviceWorkers:'block',
      ...desktop.desktopOptions({ width:1440, height:1000 }),
    });
    try {
      await verifyPeHomeOrder(await guest.newPage(), config, info, id, verify);
    } finally { await guest.close(); }
  });
}
