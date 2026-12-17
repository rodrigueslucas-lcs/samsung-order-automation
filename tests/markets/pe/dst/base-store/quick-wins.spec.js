import { test } from '@playwright/test';
import { withDstRegistered, contact, reachDelivery } from '../../../../../flows/smb/dstQuickWins';
import { summary, invalidPeAddress, stickyAtScrollPositions } from '../../../../../flows/smb/dstQuickWinAssertions';
import CheckoutPage from '../../../../../pages/CheckoutPage';
import { testData } from '../../../../../utils/testData';
import { peStickyIdentity, verifyPeGuestSticky } from '../../../../../flows/pe/dstGuestSticky';

test.describe.configure({ timeout: 420000 });
test('SAM-25082 @dst @pe @base-store @p2 - Checkout price details vouchers and promotions', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'PE', 'SAM-25082', async ({ page, addCart, readback }) => {
    const cart = await addCart();
    await reachDelivery(page, cart, 'PE');
    await summary(page, cart, readback);
  });
});
test('SAM-25083 @dst @pe @base-store @p2 - Prefilled identity and mandatory contact details', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'PE', 'SAM-25083', async ({ page, addCart }) => {
    const cart = await addCart();
    await cart.proceedToAuthenticatedCheckout();
    await contact(page, 'PE');
  });
});
test('SAM-25092 @dst @pe @base-store @p2 - Invalid address has its associated field error', async ({ browser }, info) => {
  await withDstRegistered(browser, info, 'PE', 'SAM-25092', async ({ page, addCart }) => {
    const cart = await addCart();
    await reachDelivery(page, cart, 'PE');
    await invalidPeAddress(page, new CheckoutPage(page), testData.address);
  });
});
test('SAM-25108 @dst @pe @base-store @p2 - Mobile sticky CTA on cart and checkout', async ({ browser }, info) => {
  const identity = peStickyIdentity();
  info.annotations.push({ type: 'identity', description: identity });
  if (identity === 'guest') return verifyPeGuestSticky(browser, info);
  await withDstRegistered(browser, info, 'PE', 'SAM-25108', async ({ page, addCart }) => {
    const cart = await addCart();
    await stickyAtScrollPositions(page, cart.continueButton, 'PE Cart checkout CTA');
    await reachDelivery(page, cart, 'PE');
    const checkout = new CheckoutPage(page);
    await checkout.selectNewAuthenticatedAddress();
    await checkout.fillAddress(testData.address);
    await checkout.selectShippingMethod();
    await checkout.acceptTerms();
    await stickyAtScrollPositions(page, checkout.paymentContinueButton, 'PE Checkout continue CTA');
    // Do not click the payment CTA or enter a financial journey.
  }, { mobile: true });
});
