import { reachMxGuestStandardPayment } from "../../../../../flows/mx/guestStandardPayment";
import PaymentPage from "../../../../../pages/PaymentPage";
import MarketPaymentPage from "../../../../../pages/MarketPaymentPage";
import cash from "../../../../../utils/mxCashOrder.cjs";
import holds from "../../../../../utils/qstSubmissionHold.cjs";
import guards from "../../../../../utils/destructiveGuards";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext.js";
import qstEvidenceMetadata from "../../../../../utils/qstEvidenceMetadata.js";
import { test, expect } from "./mxQst.fixture";
import { reachMxGuestPayment } from "../../dst/base-store/mxFlows";

const { recordBusinessEvidence } = evidenceContext;
const { getMxQstEvidenceMetadata } = qstEvidenceMetadata;

test.describe.configure({ timeout: 420000 });

async function validatePaymentMode({ page, mxConfig, testInfo, id, label, nestedLabel, title }) {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata(id));

  if (mxConfig.environment === "S2") {
    const observation = cash.watchCashQuote(page, mxConfig);
    try {
      await test.step("Reach MX guest payment step with an offered home delivery mode", async () => {
        await reachMxGuestStandardPayment(page, mxConfig, "mx.qst.sam-25005@example.com", {
          delivery: "STANDARD_OR_NEXT_DAY", acceptProductConditions: true,
          waitForGroupDefaults: mxConfig.sku === "SM-S936BDBMLTM",
        });
      });
      await test.step("Select Paga en efectivo and verify the Mercado Pago quote", async () => {
        const payment = new PaymentPage(page);
        const parent = page.locator("mat-expansion-panel-header.sub-type-title").filter({ hasText: /Paga en efectivo/i });
        await expect(parent).toBeVisible({ timeout: 60000 });
        const group = await payment.selectPaymentMode(/^Paga en efectivo/i, "cash-group", { option: parent });
        await payment.validateControlledPaymentPanel(group, "cash group");
        const [details, child] = await Promise.all([
          page.waitForResponse(r => r.request().method() === "GET" &&
            r.url().split("?")[0] === observation.endpoint + "details"),
          payment.selectPaymentMode(/^Paga en efectivo/i, "cash-provider", { within: payment.selectedPaymentPanel }),
        ]);
        await payment.validateControlledPaymentPanel(child, "cash provider");
        expect(details.ok()).toBe(true);
        await expect(payment.selectedPaymentPanel.getByRole("button", { name: /Ir a Mercado Pago/i })).toBeEnabled({ timeout: 30000 });
        await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/i);
        cash.verifyBuyer(await details.json());
        const quote = await observation.quote();
        recordBusinessEvidence(testInfo, { paymentMode: title, ...quote });
      });
      const hold = holds.submissionHold("MX", "S2", id);
      if (hold.hasRetainedMxCashAttempt()) {
        await testInfo.attach("Historical MX Cash reconciliation", {
          contentType: "application/json",
          body: JSON.stringify({
            startedAt: "2026-12-15T13:26:04.102Z", backendReference: "MX261215-79072355",
            providerStatus: 500, submitOrderCode: 601, confirmationValidated: false, resubmitted: false,
          }),
        });
        test.skip(true, "BLOCKED: MX S2 SAM-25005 payment outcome unconfirmed for the 15 Dec Mercado Pago 500 / checkout 601. Reconcile before resubmitting.");
      }
      hold.assertClear();
      test.skip(process.env.ALLOW_PAYMENT_SUBMIT !== "1" || process.env.ALLOW_ORDER_SUBMIT !== "1",
        "Cash selection verified. An order requires explicit payment and order opt-in.");
      await test.step("Submit once and prove the returned MX order on the receipt", async () => {
        guards.requirePaymentSubmitOptIn();
        guards.requireOptIn("ALLOW_ORDER_SUBMIT", "Cash order");
        await expect(page).toHaveURL(/^https:\/\/stg2\.shop\.samsung\.com\/mx\/checkout\/one\?step=CHECKOUT_STEP_PAYMENT(?:&|$)/);
        const button = page.getByRole("button", {name: /^Ir a Mercado Pago$/i}).filter({visible:true});
        await expect(button).toBeEnabled();
        const quote = await observation.quote();
        hold.begin();
        const [response] = await Promise.all([
          page.waitForResponse(r => r.request().method() === "POST" &&
            r.url().split("?")[0] === observation.endpoint + "submitOrder", {timeout:90000}),
          button.click(),
        ]);
        const data = await response.json();
        await testInfo.attach("Cash submitOrder", { contentType:"application/json",
          body:JSON.stringify({http:response.status(), code:/^\d{3}$/.test(data.code) ? Number(data.code) : null}) });
        expect(response.ok()).toBe(true);
        if (Number(data.code) >= 400) throw Error("MX Cash submitOrder rejected. Reconcile before retrying.");
        await page.waitForURL(u => u.origin === "https://stg2.shop.samsung.com" &&
          /^\/mx\/orderConfirmation(?:;.*)?$/i.test(u.pathname), {timeout:90000});
        const receipt = new URL(page.url());
        const orderCode = receipt.searchParams.get("orderCode") || decodeURIComponent(receipt.pathname).match(/;orderCode=([^;&]+)/i)?.[1];
        const submitted = data.orderId || data.orderCode || data.orderData?.code;
        if (submitted && submitted.split("_")[0] !== orderCode?.split("_")[0]) throw Error("MX Cash order mismatch");
        await new MarketPaymentPage(page,{market:"MX"}).validateMxOrderConfirmation(orderCode);
        hold.confirmed(orderCode);
        recordBusinessEvidence(testInfo, { paymentMode: title, ...quote, orderCode, confirmationValidated:true });
      });
    } finally { observation.stop(); }
    return;
  }
  const { checkout } = await test.step("Reach MX guest payment step", () =>
    reachMxGuestPayment(page, mxConfig, `mx.qst.${id.toLowerCase()}@example.com`));

  const button = page.getByRole("button", { name: label }).filter({ visible: true }).first();
  await test.step(`Validate ${title} payment option is available`, async () => {
    await expect(button).toBeVisible({ timeout: 60000 });
  });

  const { panel } = await test.step(`Select ${title} payment option`, async () =>
    checkout.selectPaymentMode(label)
  );

  if (nestedLabel) {
    await test.step(`Validate nested ${title} option`, async () => {
      const nestedButton = panel
        .getByRole("button", { name: nestedLabel })
        .filter({ visible: true })
        .first();
      const nestedText = panel
        .getByText(nestedLabel)
        .filter({ visible: true })
        .first();

      const nestedButtonVisible = await nestedButton.isVisible().catch(() => false);
      if (nestedButtonVisible) {
        await nestedButton.click();
        const expanded = await nestedButton.getAttribute("aria-expanded");
        if (expanded !== null) {
          await expect(nestedButton).toHaveAttribute("aria-expanded", "true");
        }
      } else {
        await expect(nestedText).toBeVisible({ timeout: 30000 });
      }
    });
  }

  await test.step("Confirm payment accordion state and checkout URL", async () => {
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/i);
  });

  recordBusinessEvidence(testInfo, {
    paymentMode: title,
    selectedWithoutSubmit: true,
    note: "Safe coverage validates the real payment option and stops before any order/payment submission.",
  });
  test.skip(true, "S1 Cash is selection-only. A verified payment and order are still required.");
}

test("SAM-25005 @qst @mx @base-store @destructive - Pay in Cash and confirm the order within 10001 MXN", async ({ page, mxConfig }, testInfo) => {
  await validatePaymentMode({
    page,
    mxConfig,
    testInfo,
    id: "SAM-25005",
    label: /Pago en efectivo|Pay in Cash|Efectivo/i,
    title: "Pay in Cash",
  });
});
