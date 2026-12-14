import { test } from "@playwright/test";
import peConfigModule from "../../../../../config/markets/pe";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext";
import peEvidenceMetadata from "../../../../../utils/qstPeEvidenceMetadata";
import { completePeInternetBankingOrder } from "../../../../../flows/pe/internetBankingOrder";

const { getPeQstConfig } = peConfigModule;
const { recordBusinessEvidence } = evidenceContext;
const { getPeQstEvidenceMetadata } = peEvidenceMetadata;

test("SAM-25097 @qst @pe @base-store @destructive @guest - Complete Internet Banking payment and order confirmation", async ({ page }, testInfo) => {
  test.setTimeout(360000);
  test.skip(!process.env.PE_STOREFRONT_URL, "PE_STOREFRONT_URL is required.");
  recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25097"));

  const config = getPeQstConfig();
  const proof=await test.step("Complete the authorized PE Internet Banking journey",()=>completePeInternetBankingOrder(page,config));
  recordBusinessEvidence(testInfo,proof);
});
