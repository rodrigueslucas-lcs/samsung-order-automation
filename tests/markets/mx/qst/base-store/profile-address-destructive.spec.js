import ProfilePage from "../../../../../pages/ProfilePage";
import MxCheckoutPage from "../../../../../pages/MxCheckoutPage";
import destructiveGuards from "../../../../../utils/destructiveGuards";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext.js";
import qstEvidenceMetadata from "../../../../../utils/qstEvidenceMetadata.js";
import { test, expect } from "./mxQstAuth.fixture";
import { prepareMxQstCart } from "./mxQstFlows";
import { continueMxDeliveryToPaymentWithRecovery } from "../../dst/base-store/mxFlows";

const { requireProfileWriteOptIn } = destructiveGuards;
const { recordBusinessEvidence } = evidenceContext;
const { getMxQstEvidenceMetadata } = qstEvidenceMetadata;

test.describe.configure({ mode: "serial", timeout: 420000 });

test.skip(process.env.ALLOW_PROFILE_WRITE !== "1", "Profile address persistence is destructive and requires ALLOW_PROFILE_WRITE=1.");

function mxAddressApiUrl(mxConfig) {
  const expectedHost = `${mxConfig.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`;
  const expectedPath = "/tokocommercewebservices/v2/mx/users/current/addresses";
  const url = new URL(process.env.MX_ADDRESS_API_URL?.trim() || `https://${expectedHost}${expectedPath}`);
  if (url.protocol !== "https:" || url.hostname !== expectedHost || url.pathname !== expectedPath || url.search) {
    throw new Error(`MX address API must use the ${mxConfig.environment} MX address endpoint.`);
  }
  return url.href;
}

async function reachRegisteredDeliveryViaUi(page, mxConfig) {
  // prepareMxQstCart already validates the controlled SKU/quantity from the
  // rendered cart. Do not re-read current-cart response bodies in this TC.
  const cart = await prepareMxQstCart(page, mxConfig);
  await cart.proceedToAuthenticatedCheckout();

  const checkout = new MxCheckoutPage(page);
  await checkout.fillRegisteredContact({
    firstName: "MX",
    lastName: "Automation",
    phone: "5512345678",
  });
  await checkout.validateCheckoutSummary(mxConfig.sku);
  return checkout;
}

test("SAM-24991 @destructive @qst @mx @base-store @registered - Add or edit saved/new address on checkout", async ({ page, mxConfig }, testInfo) => {
  requireProfileWriteOptIn();
  const addressApiUrl = mxAddressApiUrl(mxConfig);
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-24991"));
  const profile = new ProfilePage(page, { origin: mxConfig.baseUrl.origin, market: "mx", addressApiUrl });
  const marker = `QA AUTOMATION MX QST ${Date.now()}`;
  const updatedMarker = marker.replace(" QST ", " EDT ");

  try {
    await test.step("Clean stale QA-only address data and reach registered Delivery", async () => {
      await profile.deleteQaAddressesViaApi(marker);
    });

    const checkout = await test.step("Prepare authenticated checkout and open a new address form", async () => {
      const currentCheckout = await reachRegisteredDeliveryViaUi(page, mxConfig);
      const newAddress = page.getByRole("radio", { name: /Nueva direcci[oó]n|New address/i }).filter({ visible: true }).first();
      await newAddress.waitFor({ state: "visible", timeout: 60000 });
      await newAddress.check({ force: true });
      await expect(newAddress).toBeChecked({ timeout: 30000 });
      return currentCheckout;
    });

    const address = await test.step("Fill a valid MX address and opt in to save it", async () => {
      const currentAddress = await checkout.fillDelivery(
        { postalCode: "01000", street: marker, exteriorNumber: "1000" },
        { registered: true }
      );
      expect(currentAddress.lookupStatus).toBe(200);
      const saveAddress = page.getByRole("checkbox", { name: /Guardar detalles para compras futuras|Guardar.*(direcci[oó]n|env[ií]o|Mi cuenta)|Save.*address/i }).filter({ visible: true });
      await expect(saveAddress.first()).toBeVisible({ timeout: 30000 });
      await saveAddress.first().check({ force: true });
      await expect(saveAddress.first()).toBeChecked();
      return currentAddress;
    });

    await test.step("Persist Delivery and validate its checkout summary before editing the saved address", async () => {
      try {
        await continueMxDeliveryToPaymentWithRecovery(page, checkout, { postalCode: "01000", paymentMethodsRequired: false });
      } catch (error) {
        if (error.code !== "MX_DELIVERY_WRITE_UNCONFIRMED") throw error;
        await testInfo.attach("MX delivery transport", {
          body: JSON.stringify({ operation: "checkout/update", outcome: "unconfirmed", resubmitted: false }),
          contentType: "application/json",
        });
        // Recover only a saved marker from this run. A fresh native checkout
        // must restore Payment itself and display the same marker below.
        await profile.waitForQaAddressViaApi(marker);
        await page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
        await expect(page).toHaveURL(/^https:\/\/stg2\.shop\.samsung\.com\/mx\/checkout\/one\?step=CHECKOUT_STEP_PAYMENT(?:&|$)/, { timeout: 30000 });
        await checkout.validatePaymentPage({ postalCode: "01000" });
      }
    });

    await test.step("Prove the saved address persisted and return to Delivery edit mode", async () => {
      await profile.waitForQaAddressViaApi(marker);
      const deliverySummary = page.locator(".address-details__delivery-address").filter({ hasText: marker });
      await expect(deliverySummary, "The saved QA address must appear in the checkout delivery summary.")
        .toBeVisible({ timeout: 30000 });
      await page.locator(".delivery-item-actions a.actions__edit").first().click();
      await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/, { timeout: 30000 });
    });

    await test.step("Edit the saved address and verify the updated value", async () => {
      const savedAddress = page.getByText(marker, { exact: false }).filter({ visible: true }).first();
      await expect(savedAddress, "The saved QA address must be available for editing in Delivery.")
        .toBeVisible({ timeout: 30000 });
      const savedAddressCard = savedAddress.locator(
        "xpath=ancestor::*[.//a[contains(@class,'actions__edit')]][1]"
      );
      await savedAddressCard.locator("a.actions__edit").click();
      const street = page.getByRole("textbox", { name: "line2" }).filter({ visible: true }).first();
      await expect(street, "Editing the saved address must prepopulate its street.")
        .toHaveValue(marker, { timeout: 30000 });
      await street.fill(updatedMarker);
      const saveEdit = page.getByRole("button", { name: /Guardar|Save/i }).filter({ visible: true }).first();
      await expect(saveEdit, "The saved-address edit form must expose Save.").toBeVisible({ timeout: 30000 });
      await expect(saveEdit, "The edited address must pass form validation before saving.").toBeEnabled({ timeout: 30000 });
      await saveEdit.click();
      await profile.waitForQaAddressViaApi(updatedMarker);
      await expect(page.getByText(updatedMarker, { exact: false }).filter({ visible: true }).first())
        .toBeVisible({ timeout: 30000 });
    });

    recordBusinessEvidence(testInfo, {
      addressMarker: marker,
      persisted: true,
      edited: true,
      editedAddressVisible: true,
      lookupStatus: address.lookupStatus,
    });
  } finally {
    await test.step("Cleanup QA-only address data", async () => {
      await profile.deleteQaAddressesViaApi(marker);
      await profile.deleteQaAddressesViaApi(updatedMarker);
    });
  }
});
