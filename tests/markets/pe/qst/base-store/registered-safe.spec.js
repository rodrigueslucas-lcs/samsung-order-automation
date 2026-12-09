import {selectPeNewBillingAddress,assertPeBilling} from '../../../../../flows/smb/dstPeAddresses';
import {runDstSaveAddresses} from '../../../../../flows/smb/dstSaveAddresses';
import addressContracts from '../../../../../utils/dstAddressContracts.cjs';
import {completeSavedAddressCheckout} from '../../../../../flows/smb/dstAddressJourney';
import { test, expect } from "@playwright/test";
import peAuthStateModule from "../../../../../utils/peAuthState";
import peConfigModule from "../../../../../config/markets/pe";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext";
import peEvidenceMetadata from "../../../../../utils/qstPeEvidenceMetadata";
import { testData } from "../../../../../utils/testData";
import ProfilePage from "../../../../../pages/ProfilePage";
import { reachPeRegisteredDelivery } from "./peQstFlows";

const {
  PE_AUTH_STATE_PATH,
  getPeAuthState,
  hasPeAuthState,
} = peAuthStateModule;
const { getPeQstConfig } = peConfigModule;
const { recordBusinessEvidence } = evidenceContext;
const { getPeQstEvidenceMetadata } = peEvidenceMetadata;

test.describe("PE QST - registered checkout safe reuse", () => {
  test.describe.configure({ timeout: 300000 });
  test.use({ storageState: hasPeAuthState() ? PE_AUTH_STATE_PATH : undefined });

  test.beforeEach(async ({ context }) => {
    test.skip(!process.env.PE_STOREFRONT_URL, "PE_STOREFRONT_URL is required.");
    test.skip(
      !hasPeAuthState(),
      "Authenticated PE state is required in the dedicated ignored PE auth artifacts."
    );
    const auth = getPeAuthState();
    await auth.applyAuthSessionStorage(context);
  });

  test("SAM-25085 @qst @pe @base-store @safe @registered @reuse - Select saved address", async ({ page }, testInfo) => {
    test.setTimeout(300000);
    recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25085"));

    const auth = getPeAuthState();
    await test.step("Validate authenticated PE storefront session", async () => {
      await auth.validateAuthenticatedSession(page);
      await page.keyboard.press("Escape");
    });

    const config = getPeQstConfig();
    const profile = new ProfilePage(page, { origin: config.baseUrl.origin, market: "pe", addressApiUrl: config.addressApiUrl.href });
    let provisionedAddress;
    const reads=addressContracts.watchAddressReads(page,config,{market:'PE',store:'BASE_STORE'});
    try {
      // Optional guarded QA fixture; the default safe lane remains read-only.
      if (process.env.ALLOW_PROFILE_WRITE === "1") {
        const saved = await profile.inspectSavedAddressesApi();
        expect(saved.status).toBe(200);
        if (saved.count === 0) {
          provisionedAddress = profile.qaAddress(`SAVED SELECT ${Date.now()}`, testData.address);
          Object.assign(provisionedAddress, { number: "297", phone: testData.customer.phone, documentNumber: testData.customer.documentNumber });
          await test.step("Provision isolated QA saved-address prerequisite", async () => {
            await profile.createQaAddress(provisionedAddress);
            await profile.waitForQaAddressViaApi(provisionedAddress.street);
          });
        }
      }
      await reachPeRegisteredDelivery(page, config);
      const proof=await test.step('Select the native saved address, complete checkout transition and prove persisted destination',()=>completeSavedAddressCheckout(page,config,{market:'PE',store:'BASE_STORE'},reads));
      recordBusinessEvidence(testInfo,proof);
      testInfo.annotations.push({
        type: "qst-reuse-note",
        description: provisionedAddress
          ? "Saved-address selection uses an isolated QA prerequisite under ALLOW_PROFILE_WRITE=1; only that address is removed in finally."
          : "Read-only selection of an already-existing saved address. No address is created or edited.",
      });
    } finally {
      if (provisionedAddress) await profile.deleteQaAddressesViaApi(provisionedAddress.street);
    }
  });

  test("SAM-25086 @qst @pe @base-store @registered @profile-write @reuse - Save option for registered user",async({page},testInfo)=>{
    addressContracts.requireProfileWrite();
    recordBusinessEvidence(testInfo,getPeQstEvidenceMetadata('SAM-25086'));
    const config=getPeQstConfig();
    const reads=addressContracts.watchAddressReads(page,config,{market:'PE',store:'BASE_STORE'});
    try{
      await test.step('Validate existing authenticated PE session',()=>getPeAuthState().validateAuthenticatedSession(page));
      await reachPeRegisteredDelivery(page,config);
      await test.step('Save independent Shipping and Billing records, prove both in Hybris and clean only owned records',()=>runDstSaveAddresses(page,config,{market:'PE',store:'BASE_STORE',id:'SAM-25086'},reads,async()=>null,{openDstDelivery:async()=>{await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);}}));
      recordBusinessEvidence(testInfo,{shippingAndBillingPersisted:true,ownedAddressCleanup:true,paymentSubmitted:false});
    }finally{reads.stop();}
  });

  test("SAM-25087 @qst @pe @base-store @safe @registered @reuse - Checkout with a new address", async ({ page }, testInfo) => {
    test.setTimeout(300000);
    recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25087"));

    const auth = getPeAuthState();
    await test.step("Validate authenticated PE storefront session", async () => {
      await auth.validateAuthenticatedSession(page);
      await page.keyboard.press("Escape");
    });

    const config = getPeQstConfig();
    const { checkout } = await reachPeRegisteredDelivery(page, config);
    await test.step("Select new-address form", () => checkout.selectNewAuthenticatedAddress());

    await test.step("Fill and validate new delivery address", async () => {
      await checkout.fillAddress(testData.address);
      await checkout.validateAddressValues(testData.address);
    });

    await test.step('Enter and read back independent new Billing without overwriting Shipping',async()=>{
      await selectPeNewBillingAddress(page);
      await checkout.validateDifferentBillingAddress(testData.billingAddress);
      await assertPeBilling(page,testData.billingAddress);
      await checkout.validateAddressValues(testData.address);
      const saves=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] input[name="saveInAddressBook"]:not([disabled])');
      for(let i=0;i<await saves.count();i++){const save=saves.nth(i);if(await save.isChecked())await save.uncheck();await expect(save).not.toBeChecked();}
    });

    const saveAddress = page.getByRole("checkbox", {
      name: /Guardar datos de env[ií]o en Mi cuenta/i,
    });
    if (await saveAddress.isVisible().catch(() => false)) {
      if (await saveAddress.isChecked()) {
        await saveAddress.uncheck();
      }
      await expect(saveAddress).not.toBeChecked();
    }

    testInfo.annotations.push({
      type: "qst-reuse-note",
      description: "Independent new Shipping and Billing are entered and read back without overwriting each other or saving profile records.",
    });
  });
});
