import { test } from '@playwright/test';
import { withDstRegistered, contact, reachDelivery } from '../../../../../flows/smb/dstQuickWins';
import { summary } from '../../../../../flows/smb/dstQuickWinAssertions';

test.describe.configure({ timeout: 420000 });
test('SAM-24899 @dst @co @base-store @p1 - Checkout summary matches native pricing', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'CO', 'SAM-24899', async ({ page, addCart, readback }) => {
    const cart = await addCart();
    await reachDelivery(page, cart, 'CO');
    await summary(page, cart, readback, { rightSide: true });
  });
});
test('SAM-24900 @dst @co @base-store @p1 - Contact document company data and delivery', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'CO', 'SAM-24900', async ({ page, addCart }) => {
    const cart = await addCart();
    await cart.proceedToAuthenticatedCheckout();
    await contact(page, 'CO');
  });
});
