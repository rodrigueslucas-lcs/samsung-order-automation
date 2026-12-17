import { test } from '@playwright/test';
import { runDstBcVariant } from '../../../../../flows/smb/dstBcVariant';

test('SAM-25060 @dst @pe @base-store @p2 @guest - Add a priced colour variant from BC to cart', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstBcVariant(browser, info, 'PE', 'SAM-25060');
});
