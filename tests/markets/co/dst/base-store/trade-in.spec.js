import { test } from '@playwright/test';
import { verifyCoCartTrade, verifyCoPdpTrade } from '../../../../../flows/co/dstTradeIn';

test.use({ trace: 'off', screenshot: 'off', video: 'off', serviceWorkers: 'block' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24891 @dst @co @base-store @p2 @guest - Add trade-in from BC/PDP page', async ({}, info) => {
  await verifyCoPdpTrade(info);
});

test('SAM-24894 @dst @co @base-store @p2 @registered - Verify trade-in on cart page', async ({ browser }, info) => {
  await verifyCoCartTrade(browser, info);
});
