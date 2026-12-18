import { test } from '@playwright/test';
import { runPeEppDesktop } from '../../../../../flows/pe/dstEppDesktop';

test.describe.configure({ timeout: 600000, retries: 0 });

test('SAM-25124 @dst @pe @epp @p2 @registered - UI validation in desktop view', async ({ browser }, info) => {
  await runPeEppDesktop(browser, info);
});
