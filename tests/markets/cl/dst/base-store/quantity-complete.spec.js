import { test } from '@playwright/test';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import { runCompleteQuantity } from '../../../../../flows/smb/dstCartQuantity';
import { addConfiguredProductToClCart } from '../../../../../flows/cl/qstFlows';

test('SAM-24792 @dst @cl @base-store @p2 - Increase decrease and native deletion', async ({ browser }, info) => {
  test.setTimeout(420000);
  await withDstGuestScenario(browser, info, 'CL', 'SAM-24792', async (page, config) => {
    const cart = await addConfiguredProductToClCart(page, config);
    await cart.validateProductInCart();
    await runCompleteQuantity(page, cart, config, { market: 'CL', store: 'BASE_STORE', quantityMessages: false });
  });
});
