import { expect, test } from '@playwright/test';
import CheckoutPage from '../../pages/CheckoutPage';
import { acceptPeEppTerms } from '../eppPeCheckout';
import runtime from '../../utils/eppRuntimeData.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';
import pickup from '../../utils/peDstEppPickup.cjs';
import summary from '../../utils/peGuestPickup.cjs';
import controls from './pickupControls.cjs';

export async function preparePeEppPickup(page, config, info) {
  const contact = runtime.getEppContact(config);
  const address = runtime.getEppRuntimeData(config)?.delivery;
  if (!contact || !address) throw Error('BLOCKED: MISSING_EPP_CONTACT_DATA');
  const checkout = new CheckoutPage(page, { storefront: config });
  checkout.screenshot = async () => {};
  const save = page.getByRole('checkbox', { name: /Guardar datos de env[ií]o en Mi cuenta/i });
  const preventSave = async () => {
    if (await save.isVisible()) {
      if (await save.isChecked()) await save.uncheck();
      await expect(save).not.toBeChecked();
    }
  };
  await test.step('Verify the registered PE programme and enter the checkout address without saving it', async () => {
    await business.proveCheckout(page, config);
    await page.waitForURL(/CHECKOUT_STEP_(CONTACT_INFO|DELIVERY)/, { timeout: 60000 });
    business.assertStoreRoute(page.url(), config, /^checkout\//);
    if (new URL(page.url()).searchParams.get('step') === 'CHECKOUT_STEP_CONTACT_INFO') {
      await checkout.fillCustomerData(contact).catch(() => { throw Error('PE_EPP_PICKUP_CONTACT_ENTRY_FAILED'); });
    } else {
      // Delivery can open directly for a registered shopper. Verify the
      // existing contact without attaching any personal fields to the report.
      const saved = page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"]');
      await expect(saved).toBeVisible();
      await expect.poll(async () => pickup.matchesContact(await saved.innerText(), contact.phone)).toBe(true);
    }
    await expect(page).toHaveURL(url => url.searchParams.get('step') === 'CHECKOUT_STEP_DELIVERY');
    business.assertStoreRoute(page.url(), config, /^checkout\//);
    await checkout.selectNewAuthenticatedAddress();
    await preventSave();
    try {
      await checkout.fillAddress(address);
      await checkout.validateAddressValues(address);
    } catch {
      throw Error('PE_EPP_PICKUP_ADDRESS_ENTRY_FAILED');
    }
    await preventSave();
  });
  const panel = await controls.choosePickupStore(page, info, pickup.isPickupUpdate);
  await test.step('Complete billing and advance once with pickup selected', async () => {
    await controls.fillPickupBilling(page, address).catch(() => { throw Error('PE_EPP_PICKUP_BILLING_ENTRY_FAILED'); });
    await preventSave();
    await acceptPeEppTerms(page);
    business.assertStoreRoute(page.url(), config, /^checkout\//);
    await expect(panel.locator('input[name="store_option"]:checked')).toHaveCount(1);
    // The home delivery helper can reselect shipping on an alert. A pickup
    // failure must stop here before the payment step.
    await expect(checkout.paymentContinueButton).toBeEnabled({ timeout: 30000 });
    await checkout.paymentContinueButton.click();
    await expect(page).toHaveURL(url => url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT', { timeout: 60000 });
    business.assertStoreRoute(page.url(), config, /^checkout\//);
  });
  await test.step('Match the pickup method and Miraflores store in collapsed Delivery', async () => {
    await expect(panel).toBeHidden();
    const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    await expect(delivery).toBeVisible({ timeout: 30000 });
    await expect.poll(async () => summary.matchesCollapsed(await delivery.innerText()), { timeout: 30000 }).toBe(true);
    await info.attach('PE EPP collapsed pickup', {
      body: JSON.stringify({ pickupTextMatched: true, selectedStoreMatched: true, deliveryCollapsed: true }),
      contentType: 'application/json',
    });
  });
}
