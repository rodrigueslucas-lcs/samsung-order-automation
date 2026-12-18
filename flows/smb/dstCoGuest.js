import { expect } from '@playwright/test';
import { addConfiguredProductToCoCart } from '../../tests/markets/co/qst/base-store/coQstFlows';
import { continueCoDstPayment } from './dstAddressJourney';
import shipping from '../co/shippingReadiness.cjs';
import home from '../../utils/coQstSavedSelection.cjs';
import transition from '../co/deliveryTransition.cjs';
import reminder from '../co/notificationReminder.cjs';
import scheduled from '../co/mobileScheduledDelivery.cjs';

async function selectHomeAndProceed(page, delivery, validateHome, allowSameDay, info) {
  const dismissAndClick = async (target, item) => {
    await reminder.dismissCoNotificationReminder(target);
    await item.click();
  };
  await expect(delivery.locator('ul.delivery_list').filter({ visible: true }).first()).toBeVisible({ timeout: 30000 });
  const scheduledDefault = allowSameDay && await scheduled.hasOnlyScheduledDefault(page, delivery, info);
  if (!scheduledDefault) await home.selectHomeDeliveryGroups(page, delivery, dismissAndClick, { allowSameDay });
  for (const [name, text] of [
    ['termsAndCondition', /Acepto los.*T[eé]rminos\s*&\s*Condiciones/i],
    ['termsAndCondition2', /Autorizo a SAMSUNG ELECTRONICS COLOMBIA.*datos personales/i],
  ]) {
    const input = delivery.locator(`input[name="${name}"]`);
    const terms = input.locator('xpath=ancestor::mat-checkbox[1]');
    await expect(terms).toBeVisible();
    await expect(terms).toContainText(text);
    await reminder.dismissCoNotificationReminder(page);
    await input.check();
    await expect(input).toBeChecked();
  }
  const next = delivery.getByRole('button', { name: /Continuar con el pago/i });
  if (await delivery.getByRole('listitem').filter({ hasText: /Eco Renueva/i }).first().isVisible()) {
    await transition.advanceCoDeliveryToPayment(page, delivery, next, { click: dismissAndClick });
  } else {
    await dismissAndClick(page, next);
  }
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/, { timeout: 60000 });
  if (scheduledDefault) await scheduled.verifyScheduledTransition(page, info);
  if (!validateHome) return;
  // Check the collapsed delivery summary, not an editable field or the invoice.
  const address = delivery.locator('.address__formatted-address').filter({ visible: true }).first();
  await expect(address).toBeVisible();
  await expect(address).toContainText(/Carrera\s+7\s*#\s*113-43\b/i);
  for (const text of [/Usaqu[eé]n/i, /Oficina/i, /Bogot[aá]/i]) await expect(address).toContainText(text);
  await expect(delivery.locator('ul.delivery_list').filter({ visible: true })).toHaveCount(0);
  await expect(page.locator('.cx-summary-label').filter({ hasText: /Eco Renueva|Env[ií]o regular/i, visible: true }).first()).toBeVisible();
}

export async function reachCoGuestPayment(page, config, observeLayout, { validateHome = false, selectHome = false, receiptEmail, shippingDiagnostics, allowSameDay = false, pickup = null } = {}) {
  if (pickup && (validateHome || selectHome || receiptEmail || allowSameDay)) throw Error('CO_DST_CONFLICTING_DELIVERY_OPTIONS');
  const cart = await addConfiguredProductToCoCart(page, config, { observeLayout });
  await cart.validateProductInCart();
  await observeLayout('cart');
  await cart.proceedToCheckout();
  const email = page.getByPlaceholder(/Escribe tu correo electr[oó]nico para tramitar el pedido/i);
  await expect(email).toBeVisible({ timeout: 30000 });
  await observeLayout('guest');
  if (receiptEmail && (!/^co-[a-f0-9]{20}@mailinator\.com$/.test(receiptEmail) ||
      process.env.DST_DIRECT_ORDER_ID !== 'SAM-24917')) throw Error('Invalid CO receipt scope');
  await email.fill(receiptEmail || 'co-dst-' + Date.now() + '@mailinator.com');
  await page.getByRole('button', { name: 'Continuar como invitado', exact: true }).click();
  const contact = page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"]');
  await expect(contact.locator('input[name="firstName"]')).toBeVisible({ timeout: 60000 });
  await observeLayout('contact');
  for (const [field, value] of [['firstName','Cliente'], ['lastName','Prueba'], ['phone',receiptEmail ? '3000000000' : '3001234567']]) {
    await contact.locator('input[name="' + field + '"]').fill(value);
  }
  const type = contact.locator('mat-select[name="identificationType"]');
  await type.click();
  await page.getByRole('option', { name: /Pasaporte/i }).click();
  await expect(type).toContainText(/Pasaporte/i);
  await contact.locator('input[name="vatNumber"]').fill(receiptEmail ? 'QA0000000' : 'AB1234567');
  const natural = contact.getByRole('checkbox', { name: 'Persona Natural', exact: true });
  if (await natural.isVisible()) await natural.check();
  const company = contact.locator('input[name="purchaseCompany"]');
  if (await company.isVisible()) await company.uncheck();
  await contact.getByRole('button', { name: /Continuar con el m[eé]todo de env[ií]o/i }).click();
  const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/, { timeout: 60000 });
  await shipping.waitForCoShippingForm(delivery, shippingDiagnostics);
  for (const [field, value] of [['regionIso','Bogota, D.C.'], ['town','BOGOTA, D.C.'], ['line2_a','Carrera'], ['line1','Oficina']]) {
    const select = delivery.locator('mat-select[name="' + field + '"]');
    await select.click();
    await page.getByRole('option', { name: value, exact: true }).click();
    await expect(select).toContainText(value);
  }
  for (const [field, value] of receiptEmail ? [['line2_b','123'], ['line2_c','123-00'], ['line2_d','Prueba'], ['apartment','101']] : [['line2_b','7'], ['line2_c','113-43'], ['line2_d','Usaquen'], ['apartment','607']]) {
    await delivery.locator('input[name="' + field + '"]').fill(value);
  }
  await delivery.locator('input[name="sameAsShipping"]').check();
  await observeLayout('delivery');
  if (pickup) await pickup.select(delivery);
  if (validateHome || selectHome) await selectHomeAndProceed(page, delivery, validateHome,
    selectHome && !validateHome && config.environment === 'S2' && allowSameDay, shippingDiagnostics);
  else await continueCoDstPayment(page, config, { market: 'CO', store: 'BASE_STORE' });
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  if (pickup) await pickup.collapsed();
  await observeLayout('payment');
}
