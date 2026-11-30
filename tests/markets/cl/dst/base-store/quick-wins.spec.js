import { test } from '@playwright/test';
import { withDstRegistered, contact } from '../../../../../flows/smb/dstQuickWins';
import { summary } from '../../../../../flows/smb/dstQuickWinAssertions';

test.describe.configure({ timeout: 420000 });
test('SAM-24793 @dst @cl @base-store @p1 - Cart summary details and native prices', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'CL', 'SAM-24793', async ({ page, addCart, readback }) => {
    const cart = await addCart();
    await summary(page, cart, readback, { rightSide: true });
  });
});
test('SAM-24810 @dst @cl @base-store @p1 - Contact details with official valid RUT', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'CL', 'SAM-24810', async ({ page, addCart }) => {
    const cart = await addCart();
    await cart.proceedToAuthenticatedCheckout();
    await contact(page, 'CL');
  });
});
