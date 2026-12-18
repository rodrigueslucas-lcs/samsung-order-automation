import { test, expect } from '@playwright/test';
import { withDstEpp } from '../../../../../flows/smb/dstEppContext';
import { verifyPreparedCartAddon } from '../../../../../flows/smb/dstCartAddons';

test('SAM-25026 @dst @mx @epp @p2 @registered - Add a product from Products purchased together', async ({ browser }, info) => {
  const id = 'SAM-25026';
  test.setTimeout(420000);
  await withDstEpp(browser, info, 'MX', id, async ({ page, config, addCart, scope }) => {
    if (config.program !== 'pymesmx' || config.environment !== 'S2') throw Error('DST_MX_EPP_S2_REQUIRED');
    await addCart();
    const before = await scope.readCart();
    await expect(page).toHaveURL(config.cartUrl.href);
    await expect(page.getByRole('main').getByText(config.sku, { exact: true })).toBeVisible({ timeout: 30000 });
    const sku = await verifyPreparedCartAddon(page, config, info,
      { id, market: 'MX', store: 'EPP' }, scope.readCart, before);
    scope.confirmAddition(before, sku, 'cart-addons');
  });
});
