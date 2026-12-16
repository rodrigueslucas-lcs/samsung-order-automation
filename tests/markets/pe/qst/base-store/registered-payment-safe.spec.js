import { test } from "@playwright/test";
import peAuthStateModule from "../../../../../utils/peAuthState";
import peConfigModule from "../../../../../config/markets/pe";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext";
import peEvidenceMetadata from "../../../../../utils/qstPeEvidenceMetadata";
import { completePeRegisteredCashOrder } from "../../../../../flows/pe/registeredCashOrder";
import { completePeRegisteredCardOrder } from "../../../../../flows/pe/registeredCardOrder";
import cardAttempt from "../../../../../utils/peCardOrderAttempt.cjs";
import sharedConfirmation from "../../../../../utils/peQstConfirmation.cjs";
import orderHolds from "../../../../../utils/qstSubmissionHold.cjs";
import evidence from "../../../../../reporting/evidence/pePaymentEvidence.cjs";

const {
  PE_AUTH_STATE_PATH,
  getPeAuthState,
  hasPeAuthState,
} = peAuthStateModule;
const { getPeQstConfig } = peConfigModule;
const { recordBusinessEvidence } = evidenceContext;
const { getPeQstEvidenceMetadata } = peEvidenceMetadata;

test.describe("PE QST - registered payment scenarios", () => {
  // Fixture setup (including a fresh Chrome page) must share the test budget.
  test.describe.configure({ timeout: 360000 });
  test.use({ storageState: hasPeAuthState() ? PE_AUTH_STATE_PATH : undefined });

  test.beforeEach(async ({ context }, testInfo) => {
    // A confirmed prior rejection prevents any new checkout or session renewal.
    if (testInfo.title.startsWith("SAM-25096 ")) {
      await evidence.checkRetainedPayment(orderHolds.submissionHold("PE", getPeQstConfig().environment, "SAM-25096"), testInfo);
    }
    test.skip(!process.env.PE_STOREFRONT_URL, "PE_STOREFRONT_URL is required.");
    test.skip(!hasPeAuthState(), "Authenticated PE state is required.");
    const auth = getPeAuthState();
    await auth.applyAuthSessionStorage(context);
  });

  test("SAM-25095 @qst @pe @base-store @destructive @registered - Complete credit/debit card payment with registered user", async ({ page }, testInfo) => {
    test.setTimeout(360000);
    recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25095"));
    const config = getPeQstConfig();
    cardAttempt.assertAvailable(config);

    const auth = getPeAuthState();
    await test.step("Validate authenticated PE storefront session", async () => {
      await auth.validateAuthenticatedSession(page);
      await page.keyboard.press("Escape");
    });

    const proof = await completePeRegisteredCardOrder(page, config);
    sharedConfirmation.capture(config, proof);
    recordBusinessEvidence(testInfo, { ...proof, authorizedSubmit: true, environment: config.environment });
  });

  test("SAM-25096 @qst @pe @base-store @destructive @registered - Complete Cash Payment and new order confirmation", async ({ page }, testInfo) => {
    test.setTimeout(360000);
    recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25096"));
    const config = getPeQstConfig();
    cardAttempt.assertAvailable(config, { id: "SAM-25096" });

    const auth = getPeAuthState();
    await test.step("Validate authenticated PE storefront session", async () => {
      await auth.validateAuthenticatedSession(page);
      await page.keyboard.press("Escape");
    });

    const proof = await test.step("Complete the authorized Cash payment journey", () => completePeRegisteredCashOrder(page, config));
    recordBusinessEvidence(testInfo, proof);
  });
});
