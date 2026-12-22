import { validateMxGuestSummary } from '../../../../../flows/smb/dstMxCartSummary';
import { validateMxRegisteredSummary } from '../../../../../flows/mx/dstRegisteredSummary';
import { test } from '@playwright/test';
import { withDstRegistered, contact, reachDelivery } from '../../../../../flows/smb/dstQuickWins';
import { summary } from '../../../../../flows/smb/dstQuickWinAssertions';

test.describe.configure({ timeout: 420000 });
test('SAM-24973 @dst @mx @base-store @p2 - Cart summary details match native prices', async ({ browser }, info) => {
  if (process.env.DST_MX_SUMMARY_IDENTITY === 'registered') return validateMxRegisteredSummary(browser, info);
  await validateMxGuestSummary(browser, info, 'SAM-24973');
});
test('SAM-24989 @dst @mx @base-store @p1 - Checkout summary values vouchers and promotions', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'MX', 'SAM-24989', async ({ page, addCart, readback }) => {
    const cart = await addCart();
    await reachDelivery(page, cart, 'MX');
    await summary(page, cart, readback, { rightSide: true });
  });
});
test('SAM-24990 @dst @mx @base-store @p1 - Registered contact data and delivery transition', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'MX', 'SAM-24990', async ({ page, addCart }) => {
    const cart = await addCart();
    await cart.proceedToAuthenticatedCheckout();
    await contact(page, 'MX');
  });
});
