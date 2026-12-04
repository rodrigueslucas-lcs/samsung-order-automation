import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-25016 @dst @mx @base-store @p1 @mobile - Sticky Checkout on Cart and Checkout', async ({ browser }, info) => {
  test.setTimeout(420000);
  await runDstStaticCase(browser, info, { id: 'SAM-25016', market: 'MX', store: 'BASE_STORE', kind: 'sticky' });
});
