import mxSwitch from '../../../../../flows/mx/addressSwitch.cjs';
import addressContracts from '../../../../../utils/dstAddressContracts.cjs';
import { continueMxDeliveryToPaymentWithRecovery } from "../../dst/base-store/mxFlows";
import {completeSavedAddressCheckout, runDstAddressJourney, selectDstSavedAddress} from '../../../../../flows/smb/dstAddressJourney';
import evidenceContext from "../../../../../reporting/evidence/evidenceContext.js";
import qstEvidenceMetadata from "../../../../../utils/qstEvidenceMetadata.js";
import MxCheckoutPage from "../../../../../pages/MxCheckoutPage";
import { test, expect } from "./mxQstAuth.fixture";
import { prepareMxQstCart } from "./mxQstFlows";

const { recordBusinessEvidence } = evidenceContext;
const { getMxQstEvidenceMetadata } = qstEvidenceMetadata;
const saveAddressName = /Guardar detalles para compras futuras|Guardar.*(direcci[oó]n|env[ií]o|Mi cuenta)|Save.*address/i;

test.describe.configure({ timeout: 420000 });

async function selectAddressMode(page, name) {
  const radio = page.getByRole("radio", { name }).filter({ visible: true });
  await radio.first().waitFor({ state: "visible", timeout: 60000 });
  await radio.first().locator("xpath=ancestor::mat-radio-button[1]").click();
  await expect(radio.first()).toBeChecked({ timeout: 30000 });
}

async function openNewAddressMode(page) {
  await selectAddressMode(page, /Nueva direcci[oó]n|New address/i);
}

async function reachRegisteredDeliveryForSavedAddress(page, mxConfig) {
  // Saved-address scenarios only need a clean registered checkout and the
  // address-mode UI. Use the UI-controlled cart helper instead of depending on
  // current-cart response.json(), which S2 can leave pending while the UI is
  // already healthy. This preserves the business assertion without weakening
  // the shared registered flow used by scenarios that need backend cart data.
  const cart = await prepareMxQstCart(page, mxConfig);
  await cart.validateControlledSingleSku(mxConfig.sku);
  await cart.proceedToAuthenticatedCheckout();

  const checkout = new MxCheckoutPage(page);
  await checkout.fillRegisteredContact({
    firstName: "MX",
    lastName: "Automation",
    phone: "5512345678",
  });
  await checkout.validateCheckoutSummary(mxConfig.sku);
  await checkout.waitForRegisteredAddressModes();
  return { checkout, cart };
}

test("SAM-24992 @qst @mx @base-store @safe @registered - Select saved address", async ({ page, mxConfig }, testInfo) => {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-24992"));

  const reads=addressContracts.watchAddressReads(page,mxConfig,{market:'MX',store:'BASE_STORE'});
  try {
    await test.step('Reach registered Delivery and load address modes',()=>reachRegisteredDeliveryForSavedAddress(page,mxConfig));
    const proof=await test.step('Select the native saved address, complete checkout transition and prove persisted destination',()=>completeSavedAddressCheckout(page,mxConfig,{market:'MX',store:'BASE_STORE'},reads));
    recordBusinessEvidence(testInfo,proof);
  } finally {reads.stop();}
});

test("SAM-24993 @qst @mx @base-store @safe @registered - Save shipping and billing address option is available", async ({ page, mxConfig }, testInfo) => {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-24993"));

  let checkout;
  await test.step("Reach registered Delivery and open New address mode", async () => {
    ({ checkout } = await reachRegisteredDeliveryForSavedAddress(page, mxConfig));
    await openNewAddressMode(page);
  });

  let address;
  await test.step("Fill a valid MX delivery address", async () => {
    address = await checkout.fillDelivery({ postalCode: "01000", street: "Avenida Revolucion", exteriorNumber: "1000" }, { registered: true });
    expect(address.lookupStatus).toBe(200);
    expect(address.selectedColonia).toBeTruthy();
  });

  let saveAddress;
  await test.step("Validate the registered Save-address option is available", async () => {
    saveAddress = page.getByRole("checkbox", { name: saveAddressName }).filter({ visible: true });
    await expect(saveAddress.first(), "Registered MX checkout should expose the Save-address option after a valid new address is populated.").toBeVisible({ timeout: 30000 });
  });

  recordBusinessEvidence(testInfo, {
    saveOptionVisible: true,
    saveOptionDefaultChecked: await saveAddress.first().isChecked(),
    validAddressPopulated: true,
    profileWritePerformed: false,
  });
});

test("SAM-24994 @qst @mx @base-store @safe @registered - Checkout accepts a new unsaved address", async ({ page, mxConfig }, testInfo) => {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-24994"));
  const addToCartDiagnostics = [];
  const observe = (event) => {
    if (addToCartDiagnostics.length < 60) addToCartDiagnostics.push(event);
  };
  const onPageError = (error) => observe({ checkpoint: "pageerror", message: String(error.message).slice(0, 300) });
  const onConsole = (message) => {
    if (message.type() === "error") observe({ checkpoint: "console-error", message: message.text().slice(0, 300) });
  };
  const onRequest = (request) => {
    if (request.method() === "POST" && /\/users\/current\/carts\/.*\/entries/.test(request.url())) {
      observe({ checkpoint: "cart-post", path: new URL(request.url()).pathname });
    }
  };
  const onRequestFailed = (request) => {
    if (request.method() === "POST" && /\/users\/current\/carts\/.*\/entries/.test(request.url())) {
      observe({ checkpoint: "cart-post-failed", path: new URL(request.url()).pathname, failure: request.failure()?.errorText });
    }
  };

  let checkout;
  await test.step("Reach registered Delivery with Add-to-Cart diagnostics enabled", async () => {
    page.on("pageerror", onPageError);
    page.on("console", onConsole);
    page.on("request", onRequest);
    page.on("requestfailed", onRequestFailed);
    try {
      ({ checkout } = await reachRegisteredDeliveryForSavedAddress(page, mxConfig));
    } finally {
      page.off("pageerror", onPageError);
      page.off("console", onConsole);
      page.off("request", onRequest);
      page.off("requestfailed", onRequestFailed);
      await testInfo.attach("sam-24994-add-to-cart-diagnostics", {
        body: JSON.stringify(addToCartDiagnostics, null, 2),
        contentType: "application/json",
      });
    }
  });

  let address;
  await test.step("Fill a valid new address and keep it unsaved", async () => {
    await openNewAddressMode(page);
    address = await checkout.fillDelivery({ postalCode: "01000", street: "Avenida Revolucion", exteriorNumber: "1000" }, { registered: true });
    expect(address.lookupStatus).toBe(200);
    expect(address.selectedColonia).toBeTruthy();
    const saveAddress = page.getByRole("checkbox", { name: saveAddressName }).filter({ visible: true });
    if (await saveAddress.count()) {
      const checkbox = saveAddress.first();
      if (await checkbox.isChecked()) await checkbox.uncheck({ force: true });
      await expect(checkbox, "The new checkout address must remain unsaved for this TC.").not.toBeChecked();
    }
  });

  await test.step("Validate the unsaved address remains accepted in Delivery", async () => {
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i);
    await checkout.validateCheckoutSummary(mxConfig.sku);
  });

  recordBusinessEvidence(testInfo, { newAddressAccepted: true, lookupStatus: address.lookupStatus, profileWritePerformed: false });
});

test("SAM-25000 @qst @mx @base-store @safe @registered - Switch saved and new address modes", async ({ page, mxConfig }, testInfo) => {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-25000"));
  const entry = { market: 'MX', store: 'BASE_STORE', suite: 'QST', id: 'SAM-25000', action: 'switch' };
  const reads = addressContracts.watchAddressReads(page, mxConfig, entry);
  try {
    const { checkout } = await test.step("Reach registered Delivery with saved/new address modes", () =>
      reachRegisteredDeliveryForSavedAddress(page, mxConfig));
    await test.step("Prove saved Home delivery, edit it from Payment and verify the new checkout destination", async () => {
      let first, destination;
      await runDstAddressJourney(page, mxConfig, entry, reads, async () => null, {
        openDstDelivery: async () => expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/),
        async selectDstSavedAddress(page, reads) {
          first = await selectDstSavedAddress(page, reads);
          expect(String(first.postalCode)).toMatch(/^\d{5}$/);
          return first;
        },
        dstShippingFixture() {
          destination = mxSwitch.unsavedDestination(first);
          return destination;
        },
        async continueDstPayment(page, config, entry, { fresh } = {}) {
          if (!fresh) await checkout.selectNoInvoice();
          await continueMxDeliveryToPaymentWithRecovery(page, checkout, {
            postalCode: fresh ? destination.postalCode : String(first.postalCode), paymentMethodsRequired: false
          });
        },
        async editDstDelivery(page) {
          const edit = page.locator('.address-details__delivery-address').locator(
            'xpath=ancestor::*[.//a[contains(@class,"actions__edit")]][1]'
          ).locator('a.actions__edit').filter({ visible: true });
          await expect(edit).toHaveCount(1);
          await edit.click();
          await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
          await checkout.waitForRegisteredAddressModes();
        },
        async enterDstUnsavedShipping(page, config, entry, fixture) {
          await openNewAddressMode(page);
          const proof = await checkout.fillDelivery(fixture, { registered:true });
          expect(proof.lookupStatus).toBe(200);
          expect(proof.selectedColonia).toBeTruthy();
          const save = page.getByRole('checkbox', { name: saveAddressName }).filter({visible:true});
          await expect(save).toHaveCount(1);
          if (await save.isChecked()) await save.uncheck();
          await expect(save).not.toBeChecked();
        }
      });
    });
    recordBusinessEvidence(testInfo, { savedToNewRoundtripProven:true, profileWritePerformed:false, paymentSubmitted:false });
  } finally { reads.stop(); }
});
