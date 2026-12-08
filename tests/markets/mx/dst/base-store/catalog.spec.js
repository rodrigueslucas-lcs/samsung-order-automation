import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test('SAM-24970 @dst @mx @base-store @p2 - PLP to PDP variant selection and add', async ({ browser }, info) => {
  test.setTimeout(360000);
  await test.step('Select the configured native PLP product and a PDP variant, then prove that variant in cart', () => runDstStaticCase(browser, info, { id: 'SAM-24970', market: 'MX', store: 'BASE_STORE', kind: 'pdp-add' }));
});
