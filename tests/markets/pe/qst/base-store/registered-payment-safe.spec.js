import { test } from "@playwright/test";
import peAuthStateModule from "../../../../../utils/peAuthState";
import peConfigModule from "../../../../../config/markets/pe";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext";
import peEvidenceMetadata from "../../../../../utils/qstPeEvidenceMetadata";
import { reachPeRegisteredPayment } from "./peQstFlows";
import { completePeRegisteredCardOrder } from "../../../../../flows/pe/registeredCardOrder";
import cardAttempt from "../../../../../utils/peCardOrderAttempt.cjs";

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

  test.beforeEach(async ({ context }) => {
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
    recordBusinessEvidence(testInfo, { ...proof, authorizedSubmit: true, environment: config.environment });
  });

  test("SAM-25096 @qst @pe @base-store @safe @registered - Payment using Cash Payment baseline", async ({ page }, testInfo) => {
    test.setTimeout(360000);
    recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25096"));

    const auth = getPeAuthState();
    await test.step("Validate authenticated PE storefront session", async () => {
      await auth.validateAuthenticatedSession(page);
      await page.keyboard.press("Escape");
    });

    const config = getPeQstConfig();
    const { payment } = await reachPeRegisteredPayment(page, config, { expectedPaymentMode: /^Pago Efectivo\b/i });
    await test.step("Validate Pago Efectivo payment option", async () => {
      await payment.selectPagoEfectivo();
    });

    testInfo.annotations.push({
      type: "qst-reuse-note",
      description:
        "Registered-user Pago Efectivo availability and controlled payment panel are validated without payment submission. Official successful-payment criteria remain pending destructive proof.",
    });
  });
});
