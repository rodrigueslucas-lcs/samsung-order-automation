import { test } from '@playwright/test';
import { verifyMxPdpTradeIn } from '../../../../../flows/mx/dstPdpTrade';

test.describe.configure({ timeout: 420000, retries: 0 });
test.use({ trace: 'off', video: 'off', screenshot: 'off' });

test('SAM-24980 @dst @mx @base-store @p2 @guest @preqa2 - Add trade-in from BC/PDP page', async ({}, info) => {
  await verifyMxPdpTradeIn(info);
});
