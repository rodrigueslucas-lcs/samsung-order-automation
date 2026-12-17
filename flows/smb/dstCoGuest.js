import { expect } from '@playwright/test';
import { addConfiguredProductToCoCart } from '../../tests/markets/co/qst/base-store/coQstFlows';
import { continueCoDstPayment } from './dstAddressJourney';
import shipping from '../co/shippingReadiness.cjs';

export async function reachCoGuestPayment(page, config, observeLayout) {
  const cart = await addConfiguredProductToCoCart(page, config, { observeLayout });
  await cart.validateProductInCart();
  await observeLayout('cart');
  await cart.proceedToCheckout();
  const email = page.getByPlaceholder(/Escribe tu correo electr[oó]nico para tramitar el pedido/i);
  await expect(email).toBeVisible({ timeout: 30000 });
  await observeLayout('guest');
  await email.fill('co-dst-' + Date.now() + '@mailinator.com');
  await page.getByRole('button', { name: 'Continuar como invitado', exact: true }).click();
  const contact = page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"]');
  await expect(contact.locator('input[name="firstName"]')).toBeVisible({ timeout: 60000 });
  await observeLayout('contact');
  for (const [field, value] of [['firstName','Cliente'], ['lastName','Prueba'], ['phone','3001234567']]) {
    await contact.locator('input[name="' + field + '"]').fill(value);
  }
  const type = contact.locator('mat-select[name="identificationType"]');
  await type.click();
  await page.getByRole('option', { name: /Pasaporte/i }).click();
  await expect(type).toContainText(/Pasaporte/i);
  await contact.locator('input[name="vatNumber"]').fill('AB1234567');
  const natural = contact.getByRole('checkbox', { name: 'Persona Natural', exact: true });
  if (await natural.isVisible()) await natural.check();
  const company = contact.locator('input[name="purchaseCompany"]');
  if (await company.isVisible()) await company.uncheck();
  await contact.getByRole('button', { name: /Continuar con el m[eé]todo de env[ií]o/i }).click();
  const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/, { timeout: 60000 });
  await shipping.waitForCoShippingForm(delivery);
  for (const [field, value] of [['regionIso','Bogota, D.C.'], ['town','BOGOTA, D.C.'], ['line2_a','Carrera'], ['line1','Oficina']]) {
    const select = delivery.locator('mat-select[name="' + field + '"]');
    await select.click();
    await page.getByRole('option', { name: value, exact: true }).click();
    await expect(select).toContainText(value);
  }
  for (const [field, value] of [['line2_b','7'], ['line2_c','113-43'], ['line2_d','Usaquen'], ['apartment','607']]) {
    await delivery.locator('input[name="' + field + '"]').fill(value);
  }
  await delivery.locator('input[name="sameAsShipping"]').check();
  await observeLayout('delivery');
  await continueCoDstPayment(page, config, { market: 'CO', store: 'BASE_STORE' });
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  await observeLayout('payment');
}
