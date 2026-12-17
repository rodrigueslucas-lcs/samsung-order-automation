import { test, expect } from '@playwright/test';
import { withDstGuestScenario } from '../../../../../flows/smb/dstGuestRewards';
import { addConfiguredProductToClCart, selectClCheckoutOption } from '../../../../../flows/cl/qstFlows';
import { completeClRegisteredContact, continueClRegisteredDeliveryToPayment } from '../../../../../flows/cl/paymentFlows';
import { clShippingFixture } from '../../../../../flows/smb/dstClAddresses';
import addressProof from '../../../../../utils/clQstAddressProof.cjs';
import assertions from '../../../../../flows/smb/dstCartAssertions';
import evidence from '../../../../../reporting/evidence/evidenceContext';

test('SAM-24795 @dst @cl @base-store @p2 @guest - Verify Rewards copy and tooltip as a guest', async ({ browser }, info) => {
  test.setTimeout(420000);
  await withDstGuestScenario(browser, info, 'CL', 'SAM-24795', async (page, config) => {
    const prove = stage => test.step('Read the Rewards benefit and open its tooltip on ' + stage, async () => {
      const proof = await assertions.validateRewardsText(page, stage);
      evidence.recordBusinessEvidence(info, {
        market: 'CL', suite: 'DST', store: 'BASE_STORE', zephyrId: 'SAM-24795', identity: 'guest', ...proof,
      });
    });
    const cart = await addConfiguredProductToClCart(page, config);
    await cart.validateProductInCart();
    await prove('cart');
    await cart.proceedToCheckout();
    const email = page.getByPlaceholder(/Ingresa tu correo|correo electr[oó]nico|email/i).first();
    await expect(email).toBeVisible({ timeout: 30000 });
    await email.fill('cl-dst-' + Date.now() + '@mailinator.com');
    await page.getByRole('button', { name: /Compra como invitad/i }).first().click();
    await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/i, { timeout: 60000 });
    await addressProof.watchClDeliveryReminder(page);
    await prove('checkout');

    // The guest checkout exposes the same native contact and delivery forms.
    // Supply a new address, never select or persist an address book entry.
    await completeClRegisteredContact(page);
    const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    const fixture = clShippingFixture(config, 'BASE_STORE');
    await selectClCheckoutOption(page, shipping.locator('mat-select[name="regionIso"]:visible').first(), /Metropolitana/i);
    await selectClCheckoutOption(page, shipping.locator('mat-select[name="town"]:visible').first(), fixture.commune);
    await shipping.locator('input[name="line2"]:visible').first().fill(fixture.street);
    await shipping.locator('input[name="line1"]:visible').first().fill(fixture.number);
    await continueClRegisteredDeliveryToPayment(page, { addressReady: true });
    await prove('payment');
  });
});
