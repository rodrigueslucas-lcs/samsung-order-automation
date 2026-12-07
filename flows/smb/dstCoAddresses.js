import { expect } from '@playwright/test';
import { reachDelivery } from './dstQuickWins';
import business from '../../utils/eppBusinessAssertions.cjs';
import runtime from '../../utils/eppRuntimeData.cjs';
import readiness from '../co/shippingReadiness.cjs';
import reminder from '../co/notificationReminder.cjs';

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

export async function enterCoShippingBilling(page, delivery) {
  await selectCoAddressMode(page, delivery, 'Shipping');
  await readiness.waitForCoShippingForm(delivery);
  for (const [name, value] of [['regionIso', 'Bogota, D.C.'], ['town', 'BOGOTA, D.C.'], ['line2_a', 'Carrera'], ['line1', 'Oficina']]) await selectCoField(page, delivery, name, value);
  for (const [name, value] of [['line2_b', '7'], ['line2_c', '113-43'], ['line2_d', 'Usaquen'], ['apartment', '607']]) {
    const input = delivery.locator(`input[name="${name}"]`);
    await input.fill(value); await expect(input).toHaveValue(name === 'line2_c' ? /#?\s*113-43$/ : value);
  }
  const same = delivery.locator('input[name="sameAsShipping"]');
  await same.uncheck(); await expect(same).not.toBeChecked();
  const newBilling = delivery.locator('input[name="addressOptionBilling"][value="NEW_ADDRESS"]');
  if (await newBilling.isEnabled()) await selectCoAddressMode(page, delivery, 'Billing');
  else await expect(delivery.locator('mat-select[name="departmentBilling"]')).toBeVisible();
  await selectCoField(page, delivery, 'departmentBilling', 'Bogota, D.C.');
  await selectCoField(page, delivery, 'municipalityBilling', 'BOGOTA, D.C.');
  const billing = delivery.locator('input[name="line1"]');
  const street = 'Carrera 7 #113-43, Oficina 607, Usaquen';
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
  await expect(delivery.locator('input[name="line2_c"]')).toHaveValue(/#?\s*113-43$/);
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
  await enterCoShippingBilling(page, delivery);
  if (entry.action === 'new') return;
  throw new Error(`DST_OFFICIAL_GAP: ${entry.action}: new Shipping/Billing fields and Save controls proven; approved distinct billing fixture/Payment transition, dual Hybris persistence or Payment-to-Edit readback required by this SAM remain unverified. No profile write or payment submitted.`);
}
