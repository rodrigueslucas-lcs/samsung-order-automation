import { test } from '@playwright/test';
import { verifyPePdpTradeUp } from '../../../../../flows/pe/dstPdpTradeUp';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 420000 });

test('SAM-25073 @dst @pe @base-store @p2 @guest @preqa2 - Add Trade-up from BC/PDP page', async ({}, info) => {
  await verifyPePdpTradeUp(info);
});
