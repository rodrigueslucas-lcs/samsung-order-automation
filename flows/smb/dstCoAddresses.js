import { expect } from '@playwright/test';
import { reachDelivery } from './dstQuickWins';
import business from '../../utils/eppBusinessAssertions.cjs';
import runtime from '../../utils/eppRuntimeData.cjs';
import readiness from '../co/shippingReadiness.cjs';
import reminder from '../co/notificationReminder.cjs';
import transition from '../co/deliveryTransition.cjs';
import eppCheckout from '../co/eppCheckout.cjs';

// Existing CO QST mass and native field mappings, with DST readback assertions.
export async function selectCoAddressMode(page, delivery, kind) {
  const input = delivery.locator(`input[name="addressOption${kind}"][value="NEW_ADDRESS"]`);
  const label = input.locator('xpath=ancestor::mat-radio-button[1]').getByText(/Nueva direcci[oó]n/i);
  // Material can hide the input while its associated native label is visible.
  // Delivery navigation can precede the native dynamic-form response. Use the
  // existing label readiness wait before asserting its input is unique.
  await expect(label).toBeVisible({ timeout: 30000 });
  await expect(input).toHaveCount(1);
  if (!(await input.isChecked())) {
    await reminder.dismissCoNotificationReminder(page);
    await label.click();
  }
  await expect(input).toBeChecked();
}

async function selectCoField(page, delivery, name, value) {
  const select = delivery.locator(`mat-select[name="${name}"]`);
  await reminder.dismissCoNotificationReminder(page);
  await select.click();
  await page.getByRole('option', { name: value, exact: true }).click();
  await expect(select).toContainText(value);
}

export async function enterCoShippingBilling(page, delivery, { billingNumber = '113-43', shippingNumber = '113-43' } = {}) {
  // Reuse the existing QST synthetic address-number contract, never a new city
  // or arbitrary street. The default stays unchanged for existing consumers.
  if (![billingNumber,shippingNumber].every(number => /^(?:113|114)-\d{1,4}$/.test(number))) throw new Error('DST_CO_APPROVED_BILLING_NUMBER_REQUIRED');
  await selectCoAddressMode(page, delivery, 'Shipping');
  await readiness.waitForCoShippingForm(delivery);
  for (const [name, value] of [['regionIso', 'Bogota, D.C.'], ['town', 'BOGOTA, D.C.'], ['line2_a', 'Carrera'], ['line1', 'Oficina']]) await selectCoField(page, delivery, name, value);
  for (const [name, value] of [['line2_b', '7'], ['line2_c', shippingNumber], ['line2_d', 'Usaquen'], ['apartment', '607']]) {
    const input = delivery.locator(`input[name="${name}"]`);
    await input.fill(value); await expect(input).toHaveValue(name === 'line2_c' ? new RegExp(`#?\\s*${shippingNumber}$`) : value);
  }
  const same = delivery.locator('input[name="sameAsShipping"]');
  await same.uncheck(); await expect(same).not.toBeChecked();
  const newBilling = delivery.locator('input[name="addressOptionBilling"][value="NEW_ADDRESS"]');
  if (await newBilling.isEnabled()) await selectCoAddressMode(page, delivery, 'Billing');
  else await expect(delivery.locator('mat-select[name="departmentBilling"]')).toBeVisible();
  await selectCoField(page, delivery, 'departmentBilling', 'Bogota, D.C.');
  await selectCoField(page, delivery, 'municipalityBilling', 'BOGOTA, D.C.');
  const billing = delivery.locator('input[name="line1"]');
  const street = `Carrera 7 #${billingNumber}, Oficina 607, Usaquen`;
  await billing.fill(street); await expect(billing).toHaveValue(street);
  // Two independent Save controls must remain unchecked; no profile mutation.
  const saves = delivery.locator('input[name="saveInAddressBook"]:not([disabled])');
  await expect(saves).toHaveCount(2);
  for (let i = 0; i < 2; i++) {
    const save = saves.nth(i); await expect(save).toBeVisible();
    if (await save.isChecked()) await save.uncheck();
    await expect(save).not.toBeChecked();
  }
  // Verify the billing form did not overwrite the distinct native shipping fields.
  await expect(delivery.locator('input[name="line2_c"]')).toHaveValue(new RegExp(`#?\\s*${shippingNumber}$`));
  await expect(delivery.locator('mat-select[name="town"]')).toContainText('BOGOTA, D.C.');
}

export async function proveCoDstCheckout(page, config) {
  // The native dynamic Contact schema can still be pending after navigation.
  // Reuse completeContact's existing field readiness before the generic proof;
  // neither its timeout nor the shared QST assertion is changed.
  if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) await business.waitForEppContactEmail(page, config);
  await business.proveCheckout(page, config);
}

export async function runCoAddressCase(page, cart, config, entry) {
  if (entry.market !== 'CO' || !['BASE_STORE', 'EPP'].includes(entry.store)) throw new Error('DST_CO_ADDRESS_SCOPE_NOT_REVIEWED');
  if (entry.store === 'EPP') {
    const contact = runtime.getEppContact(config);
    if (!contact) throw new Error('DST_APPROVED_CO_PROGRAMME_CONTACT_REQUIRED');
    await cart.proceedToAuthenticatedCheckout();
    await proveCoDstCheckout(page, config);
    if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) await business.completeContact(page, config, contact);
  } else await reachDelivery(page, cart, 'CO');
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  const billingNumber = entry.action === 'billing' ? `114-${Date.now() % 10000}` : '113-43';
  await enterCoShippingBilling(page, delivery, { billingNumber });
  if (entry.action === 'new') return;
  if (entry.action === 'billing') {
    if (entry.store === 'EPP') {
      await eppCheckout.selectCoEppStandardDelivery(page, config);
      // The existing combined EPP terms helper copies Shipping to Billing.
      // This official distinct-address case must preserve both entered forms.
      // Reuse its observed terms and explicit marketing permission contract.
      const marketing = page.locator('input[name="marketingOptIn"]');
      const requiredMarketing = await marketing.count() && await marketing.getAttribute('required') !== null && !await marketing.isChecked();
      if (requiredMarketing && process.env.CO_EPP_ALLOW_PRIMARY_MARKETING !== '1') throw new Error('DST_CO_EPP_CONSENT_REQUIRED');
      for (const name of ['termsAndCondition', 'privacyPolicy', 'termsAndConditionDeliveryInstallation']) {
        const box = page.locator(`input[name="${name}"]`);
        if (await box.count()) { if (!await box.isChecked()) await box.check(); await expect(box).toBeChecked(); }
      }
      if (requiredMarketing) { await marketing.check(); await expect(marketing).toBeChecked(); }
      await expect(delivery.locator('input[name="sameAsShipping"]')).not.toBeChecked();
      await expect(delivery.locator('input[name="line1"]')).toHaveValue(`Carrera 7 #${billingNumber}, Oficina 607, Usaquen`);
      await page.getByRole('button', { name: 'Continuar con el pago', exact: true }).click();
    } else {
      for (const name of ['termsAndCondition', 'termsAndCondition2']) {
        const box = delivery.locator(`input[name="${name}"]`);
        await reminder.dismissCoNotificationReminder(page); await box.check(); await expect(box).toBeChecked();
      }
      await transition.advanceCoDeliveryToPayment(page, delivery, delivery.getByRole('button', { name: /Continuar con el pago/i }), {
        click: async (target, control) => { await reminder.dismissCoNotificationReminder(target); await control.click(); },
      });
    }
    await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
    if (entry.store === 'EPP') business.assertStoreRoute(page.url(), config, /^checkout\//);
    await expect(page.locator('.address-details__delivery-address')).toContainText('113-43');
    await expect(page.locator('.address-details__billing-address')).toContainText(billingNumber);
    return; // Navigation only: no payment object or submitter is instantiated.
  }
  throw new Error(`DST_OFFICIAL_GAP: ${entry.action}: new Shipping/Billing fields and Save controls proven; approved distinct billing fixture/Payment transition, dual Hybris persistence or Payment-to-Edit readback required by this SAM remain unverified. No profile write or payment submitted.`);
}
