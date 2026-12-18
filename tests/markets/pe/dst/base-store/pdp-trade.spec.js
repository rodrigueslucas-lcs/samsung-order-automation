import { test } from '@playwright/test';
import { verifyPePdpTradeIn } from '../../../../../flows/pe/dstPdpTrade';

test.describe.configure({ timeout: 420000, retries: 0 });

test('SAM-25072 @dst @pe @base-store @p2 @guest - Add Trade-in from BC/PDP page', async ({}, info) => {
  await verifyPePdpTradeIn(info);
});
