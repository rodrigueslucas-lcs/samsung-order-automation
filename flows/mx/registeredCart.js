import { expect } from '@playwright/test';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import direct from '../../utils/mxRegisteredOrder.cjs';
import { mxQstCart, prepareMxQstCart } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import { continueMxDeliveryToPaymentWithRecovery } from '../../tests/markets/mx/dst/base-store/mxFlows';

async function registeredCart(page, config) {
  const cart = mxQstCart(page, config);
  const endpoint = "https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/mx/users/current/carts/current";
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method() === "GET" && r.url().split("?")[0] === endpoint),
    page.goto(config.cartUrl.href, { waitUntil: "domcontentloaded" }),
  ]);
  expect(response.status()).toBe(200);
  const action = direct.cartAction(await response.json(), config.sku);
  if (action === "ADD") {
    // Refuse to clear an item restored between the empty check and the PDP.
    await page.route("**/carts/*/entries/**", route =>
      route.request().method() === "DELETE" ? route.abort() : route.fallback());
    return prepareMxQstCart(page, config);
  }
  const main = page.getByRole("main");
  await expect(main.getByText(config.sku, { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(main.getByRole("textbox", { name: "Quantity" })).toHaveValue("1");
  await expect(main.getByRole("button", { name: /^Remove$/i })).toHaveCount(1);
  return cart;
}

export async function reachRegisteredPaymentViaUi(page, config, local) {
  const cart = local ? await registeredCart(page, config) : await prepareMxQstCart(page, config);
  await cart.proceedToAuthenticatedCheckout();

  const checkout = new MxCheckoutPage(page);
  await checkout.fillRegisteredContact({
    firstName: "MX",
    lastName: "Automation",
    phone: "5512345678",
  });
  await checkout.validateCheckoutSummary(config.sku);

  const newAddress = page
    .getByRole("radio", { name: /Nueva direcci[oó]n|New address/i })
    .filter({ visible: true })
    .first();
  const newAddressAvailable = await newAddress
    .waitFor({ state: "visible", timeout: 60000 })
    .then(() => true)
    .catch(() => false);
  if (newAddressAvailable) {
    await newAddress.check({ force: true });
    await expect(newAddress).toBeChecked({ timeout: 30000 });
  }

  await checkout.fillDelivery(
    { postalCode: "01000", street: "Avenida Revolucion", exteriorNumber: "1000" },
    { registered: true }
  );
  await continueMxDeliveryToPaymentWithRecovery(page, checkout, { postalCode: "01000" });
}
