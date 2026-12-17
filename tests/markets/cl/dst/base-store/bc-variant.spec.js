import { test } from '@playwright/test';
import { runDstBcVariant } from '../../../../../flows/smb/dstBcVariant';

test('SAM-24789 @dst @cl @base-store @p2 @guest - Add a priced colour variant from BC to cart', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstBcVariant(browser, info, 'CL', 'SAM-24789');
});
