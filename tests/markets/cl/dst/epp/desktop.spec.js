import { test } from '@playwright/test';
import { runClEppDesktop } from '../../../../../flows/cl/dstEppDesktop';

test.describe.configure({ timeout: 600000, retries: 0 });

test('SAM-24850 @dst @cl @epp @p2 @registered - UI validation in desktop view', async ({ browser }, info) => {
  await runClEppDesktop(browser, info);
});
