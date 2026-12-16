import { reachMxGuestStandardPayment } from "../../../../../flows/mx/guestStandardPayment";
import PaymentPage from "../../../../../pages/PaymentPage";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext.js";
import qstEvidenceMetadata from "../../../../../utils/qstEvidenceMetadata.js";
import { test, expect } from "./mxQst.fixture";
import { reachMxGuestPayment } from "../../dst/base-store/mxFlows";

const { recordBusinessEvidence } = evidenceContext;
const { getMxQstEvidenceMetadata } = qstEvidenceMetadata;

test.describe.configure({ timeout: 420000 });

async function validatePaymentMode({ page, mxConfig, testInfo, id, label, nestedLabel, title }) {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata(id));

  if (mxConfig.environment === "S2" && mxConfig.sku === "SM-S936BDBMLTM") {
    await test.step("Reach MX guest payment step with next-day delivery", async () => {
      await reachMxGuestStandardPayment(page, mxConfig, "mx.qst.sam-25005@example.com", {
        delivery: "NEXT_DAY", acceptProductConditions: true,
      });
    });
    await test.step("Select Paga en efectivo and verify Mercado Pago without submitting", async () => {
      const payment = new PaymentPage(page);
      const parent = page.locator("mat-expansion-panel-header.sub-type-title").filter({ hasText: /Paga en efectivo/i });
      await expect(parent).toBeVisible({ timeout: 60000 });
      const group = await payment.selectPaymentMode(/^Paga en efectivo/i, "cash-group", { option: parent });
      await payment.validateControlledPaymentPanel(group, "cash group");
      const [details, child] = await Promise.all([
        page.waitForResponse(r => r.request().method() === "GET" &&
          new URL(r.url()).pathname === "/tokocommercewebservices/v2/mx/users/current/carts/current/paymentmodes/mx-mercadoCash/details"),
        payment.selectPaymentMode(/^Paga en efectivo/i, "cash-provider", { within: payment.selectedPaymentPanel }),
      ]);
      await payment.validateControlledPaymentPanel(child, "cash provider");
      expect(details.ok()).toBe(true);
      await expect(payment.selectedPaymentPanel.getByRole("button", { name: /Ir a Mercado Pago/i })).toBeEnabled({ timeout: 30000 });
      await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/i);
      recordBusinessEvidence(testInfo, { paymentMode: title, selectedWithoutSubmit: true, sku: mxConfig.sku });
    });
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
}

test("SAM-25005 @qst @mx @base-store @safe - Pay in Cash payment mode is available and selectable", async ({ page, mxConfig }, testInfo) => {
  await validatePaymentMode({
    page,
    mxConfig,
    testInfo,
    id: "SAM-25005",
    label: /Pago en efectivo|Pay in Cash|Efectivo/i,
    title: "Pay in Cash",
  });
});
