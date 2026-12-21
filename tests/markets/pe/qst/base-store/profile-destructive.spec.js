import { expect, test } from "@playwright/test";
import CheckoutPage from "../../../../../pages/CheckoutPage";
import ProfilePage from "../../../../../pages/ProfilePage";
import peAuthStateModule from "../../../../../utils/peAuthState";
import peConfigModule from "../../../../../config/markets/pe";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext";
import peEvidenceMetadata from "../../../../../utils/qstPeEvidenceMetadata";
import { testData } from "../../../../../utils/testData";
import { addConfiguredProductToPeCart } from "./peQstFlows";
import { editPeDestination, ensurePeRequiredTerms } from "../../../../../flows/pe/dstAddressSwitch";
import peSavedEdit from "../../../../../flows/pe/checkoutSavedEdit.cjs";
import addressContracts from "../../../../../utils/dstAddressContracts.cjs";

const {
  PE_AUTH_STATE_PATH,
  getPeAuthState,
  hasPeAuthState,
} = peAuthStateModule;
const { getPeQstConfig } = peConfigModule;
const { recordBusinessEvidence } = evidenceContext;
const { getPeQstEvidenceMetadata } = peEvidenceMetadata;

test.describe("PE QST - guarded profile writes", () => {
  test.describe.configure({ timeout: 420000 });
  test.use({ storageState: hasPeAuthState() ? PE_AUTH_STATE_PATH : undefined });

  test.beforeEach(async ({ context }) => {
    test.skip(!process.env.PE_STOREFRONT_URL, "PE_STOREFRONT_URL is required.");
    test.skip(!hasPeAuthState(), "Authenticated PE state is required.");
    test.skip(
      process.env.ALLOW_PROFILE_WRITE !== "1",
      "Set ALLOW_PROFILE_WRITE=1 only for an explicitly authorized PE QA profile-address lifecycle run."
    );
    const auth = getPeAuthState();
    await auth.applyAuthSessionStorage(context);
  });

  test("SAM-25056 @destructive @qst @pe @base-store @registered @reuse - Add edit delete addresses", async ({ page }, testInfo) => {
    test.setTimeout(420000);
    recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25056"));

    const auth = getPeAuthState();
    await test.step("Validate authenticated PE storefront session", async () => {
      await auth.validateAuthenticatedSession(page);
      await page.keyboard.press("Escape");
    });

    const config = getPeQstConfig();
    const profile = new ProfilePage(page, {
      origin: config.baseUrl.origin,
      market: "pe",
      addressApiUrl: config.addressApiUrl.href,
    });

    const runId = String(Date.now());
    const created = profile.qaAddress(`PROFILE ${runId}`, testData.address);
    const updated = profile.qaAddress(`PROFILE EDITED ${runId}`, testData.address);
    created.number = "297";
    updated.number = "298";
    created.phone = testData.customer.phone;
    updated.phone = testData.customer.phone;
    created.documentNumber = testData.customer.documentNumber;
    updated.documentNumber = testData.customer.documentNumber;

    try {
      await profile.deleteQaAddressesViaApi(created.street).catch(() => 0);
      await profile.deleteQaAddressesViaApi(updated.street).catch(() => 0);

      await test.step("Create QA-only profile address", async () => {
        await profile.createQaAddress(created);
        await profile.waitForQaAddressViaApi(created.street);
      });
      await test.step("Edit QA-only profile address", async () => {
        await profile.editQaAddress(created.street, updated);
        await profile.waitForQaAddressViaApi(updated.street);
      });
      await test.step("Delete QA-only profile address", async () => {
        await profile.deleteQaAddress(updated.street);
        await profile.deleteQaAddressesViaApi(updated.street);
      });

      testInfo.annotations.push({
        type: "qst-reuse-note",
        description: "Creates, edits and deletes only QA AUTOMATION-marked PE profile addresses; cleanup is restricted to the same QA marker via the configured configured address API.",
      });
    } finally {
      await profile.deleteQaAddressesViaApi(created.street).catch(() => {});
      await profile.deleteQaAddressesViaApi(updated.street).catch(() => {});
    }
  });

  test("SAM-25084 @destructive @qst @pe @base-store @registered @reuse - Add/Edit saved/new address on checkout page", async ({ page }, testInfo) => {
    test.setTimeout(420000);
    recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25084"));

    const auth = getPeAuthState();
    await test.step("Validate authenticated PE storefront session", async () => {
      await auth.validateAuthenticatedSession(page);
      await page.keyboard.press("Escape");
    });

    const config = getPeQstConfig();
    const reads = addressContracts.watchAddressReads(page, config, {
      market: "PE", store: "BASE_STORE", suite: "QST", id: "SAM-25084",
    });
    try {
      await test.step("1. Open checkout as a registered PE customer", async () => {
        await page.goto(config.cartUrl.href, { waitUntil: "domcontentloaded" });
        const { entries } = await reads.read("cart");
        if (!Array.isArray(entries) || entries.length) throw Error("BLOCKED: PE_EMPTY_ACCOUNT_CART_REQUIRED");
        const cart = await addConfiguredProductToPeCart(page, config);
        await cart.proceedToAuthenticatedCheckout();
        await expect(page).toHaveURL(/CHECKOUT_STEP_(CONTACT_INFO|DELIVERY)/, { timeout: 60000 });
      });
      const checkout = new CheckoutPage(page);
      await test.step("2. Provide contact details and reach Delivery", async () => {
        if (new URL(page.url()).searchParams.get("step") === "CHECKOUT_STEP_DELIVERY") {
          await page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"] a.actions__edit:visible')
            .filter({ hasText: /Editar/i }).click();
        }
        await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/);
        await checkout.fillCustomerData(testData.customer);
        await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
      });
      await peSavedEdit.saveAndEdit(page, reads, checkout, testData.address, {
        editPeDestination, ensurePeRequiredTerms,
      });
    } finally {
      reads.stop();
    }
  });
});
