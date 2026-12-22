import { test } from '@playwright/test';
import { runCartLogout } from '../../../../../flows/smb/dstCartLogout';
import pe from '../../../../../config/markets/pe';
import credentials from '../../../../../utils/pePrimaryCredentials.cjs';
import contracts from '../../../../../utils/dstCartLogout.cjs';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ retries: 0, timeout: 1080000 });

test('SAM-25077 @dst @pe @base-store @p2 @registered - Cart value when Reg user logs out', async ({ browser }, info) => {
  await runCartLogout(browser, info, contracts.cartLogoutContract('PE'), pe.getPeQstConfig(), () => ({
    outgoing: { email: process.env.PE_SECOND_SAMSUNG_EMAIL, password: process.env.PE_SECOND_SAMSUNG_PASSWORD },
    incoming: credentials.resolveRuntimeCredentials(),
  }));
});
