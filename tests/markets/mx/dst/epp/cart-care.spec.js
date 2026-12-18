import { test, expect } from '@playwright/test';
import { withDstEpp } from '../../../../../flows/smb/dstEppContext';
import { verifyMxCartCare } from '../../../../../flows/mx/dstCartCare';

test('SAM-25029 @dst @mx @epp @p2 @registered - Add Samsung Care+ from cart and verify its delete control', async ({ browser }, info) => {
  const id = 'SAM-25029';
  test.setTimeout(420000);
  await withDstEpp(browser, info, 'MX', id, async ({ page, config, addCart, scope }) => {
    if (config.program !== 'pymesmx' || config.environment !== 'S2') throw Error('DST_MX_EPP_S2_REQUIRED');
    await addCart();
    const before = await scope.readCart();
    await expect(page).toHaveURL(config.cartUrl.href);
    await expect(page.getByRole('main').getByText(config.sku, { exact: true })).toBeVisible({ timeout: 30000 });
    const sku = await verifyMxCartCare(page, config, info, before);
    scope.confirmAddition(before, sku, 'cart-care');
  });
});
