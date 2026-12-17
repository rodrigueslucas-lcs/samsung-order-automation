import { test } from '@playwright/test';
import peConfig from '../../../../../config/markets/pe';
import { withDstRegistered } from '../../../../../flows/smb/dstQuickWins';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';
import { withPeTradeCart } from '../../../../../flows/pe/tradeCart';
import { runCompleteQuantity } from '../../../../../flows/smb/dstCartQuantity';
import { addConfiguredProductToPeCart } from '../../../../../flows/pe/storefrontCheckout';

test('SAM-25063 @dst @pe @base-store @p2 - Increase decrease and native deletion', async ({ browser }, info) => {
  test.setTimeout(420000);
  const entry = { id: 'SAM-25063', market: 'PE', store: 'BASE_STORE', kind: 'complete-quantity' };
  if (peConfig.targetEnvironment() !== 'S2' || process.env.PE_QST_SKU || process.env.PE_QST_PDP_URL) {
    return runDstStaticCase(browser, info, entry);
  }
  // On S2 the empty-cart view replaces the removal toast. The registered
  // fixture checks an empty cart first and restores the retained unit via UI.
  await withDstRegistered(browser, info, entry.market, entry.id, async ({ page, config }) => {
    const retained = peConfig.getPeQstConfig({ ...process.env, PE_QST_SKU: 'SM-S931BDBMLTP' });
    await withPeTradeCart(page, retained, async ({ cart: retainedCart }) => {
      await retainedCart.validateProductInCart();
      const cart = await addConfiguredProductToPeCart(page, config);
      await runCompleteQuantity(page, cart, config, { ...entry, quantityMessages: true, retainedSku: retained.sku });
    });
  });
});
