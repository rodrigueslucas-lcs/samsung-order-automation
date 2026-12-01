import { expect } from '@playwright/test';
import presentation from './cartPresentation';
import business from '../../utils/eppBusinessAssertions.cjs';

// The published MX Page Object has a proven UI confirmation + native readback.
// Do not port that dialog or replace UI deletion with API deletion elsewhere.
export async function runMxEppQuantity(page, cart, entry) {
  if (entry.market !== 'MX' || entry.store !== 'EPP' || cart.storefront?.market !== 'MX') throw new Error('DST_QUANTITY_UI_SCOPE_NOT_REVIEWED');
  business.assertStoreRoute(page.url(), cart.storefront, /^cart\/?$/);
  await cart.validateControlledSingleSku(cart.sku);
  const item = await presentation.findCartItemBySku(page, cart.sku);
  const quantity = item.getByRole('textbox', { name: 'Quantity', exact: true });
  for (const [name, value] of [['+',2],['-',1]]) {
    await item.getByRole('button', { name, exact: true }).click();
    await cart.waitForQuantityValue(quantity, String(value));
    await expect.poll(async () => {
      const { productEntries } = await cart.loadMxCartState();
      if (productEntries.length !== 1 || productEntries[0].product.code !== cart.sku) throw new Error('DST_QUANTITY_CART_SCOPE_CHANGED');
      return productEntries[0].quantity;
    }, { message: 'Quantity must be persisted, not just changed optimistically in the input' }).toBe(value);
  }
  await cart.validateControlledSingleSku(cart.sku);
  await cart.clearMxCartAndConfirmEmpty();
}
