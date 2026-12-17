import { expect } from "@playwright/test";
import { addConfiguredProductToClCart, selectClCheckoutOption } from "./qstFlows";
import { continueClRegisteredDeliveryToPayment } from "./paymentFlows";

export async function reachClGuestDelivery(page, config, observe, guestEmail) {
  const current = await addConfiguredProductToClCart(page, config, { observeDesktop: observe });
  await current.validateProductInCart();
  await observe?.('cart');
  await current.proceedToCheckout();
  const email = page.getByPlaceholder(/Ingresa tu correo|correo electr[oó]nico|email/i).first();
  await expect(email).toBeVisible({ timeout: 30000 });
  await observe?.('guest');
  await email.fill(guestEmail ?? `cl-qst-${Date.now()}@mailinator.com`);
  await page.getByRole("button", { name: /Compra como invitad/i }).first().click();
  await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/i, { timeout: 60000 });
  if (observe) {
    await expect(page.locator('input[name="firstName"]').first()).toBeVisible({timeout:30000});
    await observe('contact');
  }
  await page.locator('input[name="firstName"]').first().fill("Cliente");
  await page.locator('input[name="lastName"]').first().fill("Prueba");
  await page.locator('input[name="phone"]').first().fill("987654321");
  const document = page.locator('input[name="vatNumber"]:visible');
  if (await document.count()) await document.first().fill("12345678-5");
  await page.getByRole("button", { name: /Continuar a despacho/i }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i, { timeout: 60000 });
  await page.getByText(/Direcci[oó]n de despacho/i).filter({ visible: true }).first()
    .waitFor({ state: "visible", timeout: 60000 });
  await expect(page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] input[name="line2"]:visible').first())
    .toBeVisible({ timeout: 60000 });
}

export async function fillClGuestShippingAddress(page) {
  const shipping=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await selectClCheckoutOption(page,shipping.locator('mat-select[name="regionIso"]:visible').first(),/Metropolitana/i);
  await selectClCheckoutOption(page,shipping.locator('mat-select[name="town"]:visible').first(),/Alhu[eé]/i);
  await shipping.locator('input[name="line2"]:visible').first().fill('QA AUTOMATION SHIPPING');
  await shipping.locator('input[name="line1"]:visible').first().fill('123');
}

export async function reachClGuestPayment(page, config, observe, guestEmail) {
  await reachClGuestDelivery(page, config, observe, guestEmail);
  await fillClGuestShippingAddress(page);
  await observe('delivery');
  await continueClRegisteredDeliveryToPayment(page,{addressReady:true});
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  await observe('payment');
}
