import MarketPaymentPage from "../../../../../pages/MarketPaymentPage";
import MxCheckoutPage from "../../../../../pages/MxCheckoutPage";
import destructiveGuards from "../../../../../utils/destructiveGuards";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext.js";
import qstEvidenceMetadata from "../../../../../utils/qstEvidenceMetadata.js";
import mxTestCard from "../../../../../utils/mxTestCard.js";
import { test, expect } from "./mxQstAuth.fixture";
import direct from "../../../../../utils/mxRegisteredOrder.cjs";
import { mxQstCart, prepareMxQstCart } from "./mxQstFlows";
import { continueMxDeliveryToPaymentWithRecovery } from "../../dst/base-store/mxFlows";

const { requirePaymentSubmitOptIn } = destructiveGuards;
const { recordBusinessEvidence } = evidenceContext;
const { getMxQstEvidenceMetadata } = qstEvidenceMetadata;
const { getMxTestCard } = mxTestCard;
test.describe.configure({ retries: 0 });

test.skip(process.env.ALLOW_PAYMENT_SUBMIT !== "1", "Registered order submit is destructive and requires ALLOW_PAYMENT_SUBMIT=1.");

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

async function reachRegisteredPaymentViaUi(page, config, local) {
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

test("SAM-25002 @destructive @qst @mx @base-store @registered - Complete card payment with registered user", async ({ page, mxConfig }, testInfo) => {
  test.setTimeout(600000);
  requirePaymentSubmitOptIn();
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-25002"));
  const config = mxConfig;
  const { sku } = config;
  const hold = direct.directRun(config, testInfo);
  recordBusinessEvidence(testInfo, {
    market: "MX",
    environment: mxConfig.environment,
    sku,
    pdpUrl: config.pdpUrl.href,
    requestedPaymentPanel: "credit",
  });
  await testInfo.attach("MX Product Context", {
    body: Buffer.from(JSON.stringify({
      market: "MX",
      environment: mxConfig.environment,
      sku,
      pdpUrl: `${config.pdpUrl.origin}${config.pdpUrl.pathname}`,
    }, null, 2)),
    contentType: "application/json",
  });

  await test.step("Reach registered-user Payment with bounded Delivery recovery", async () => {
    await reachRegisteredPaymentViaUi(page, config, hold);
  });

  const payment = new MarketPaymentPage(page, { market: "MX", cardPanel: mxConfig.environment === "S2" ? "credit" : "debit" });
  const card = getMxTestCard();
  if (hold) payment.screenshot = async () => {};
  const total = page.getByRole("heading", { name: /^Total con IVA$/i }).filter({ visible: true }).locator("..");
  const amount = hold ? direct.autoApprovedTotal(await total.innerText()) : null;

  await test.step("Select Mercado Pago credit card", async () => {
    await payment.selectCreditCard();
  });

  await test.step("Fill and validate the configured test-card data", async () => {
    await payment.fillCardData(card);
    await payment.validateCreditCardReady(card);
  });

  if (hold) {
    await expect(page).toHaveURL(url => url.origin === config.baseUrl.origin &&
      url.pathname === "/mx/checkout/one" && url.searchParams.get("step") === "CHECKOUT_STEP_PAYMENT");
    expect(direct.autoApprovedTotal(await total.innerText())).toBe(amount);
    await expect(payment.creditCardOption).toHaveAttribute("aria-expanded", "true");
    await testInfo.attach("MX automatic approval range", { contentType: "application/json",
      body: JSON.stringify({ currency: "MXN", amount, ceiling: 700 }) });
    hold.begin();
  }
  const result = await test.step("Submit the payment and capture the Samsung order", async () =>
    payment.placeOrderAndCapture()
  );

  await test.step("Validate the generated MX order code", async () => {
    expect(result.orderCode).toMatch(/^MX\d{6}-\d{8}(?:_\d+)?$/i);
  });

  const confirmation = mxConfig.environment === "S2"
    ? await test.step("Validate the captured order on the confirmation page", () =>
      payment.validateMxOrderConfirmation(result.orderCode))
    : { confirmationValidated: false, finalUrl: result.finalUrl };

  if (hold) {
    expect(confirmation.confirmationValidated).toBe(true);
    const publicCode = result.orderCode.split("_")[0];
    await expect(page.getByRole("main")).toContainText(new RegExp("\\b" + publicCode + "(?:_\\d+)?\\b"));
    hold.confirmed(result.orderCode);
  }

  recordBusinessEvidence(testInfo, {
    orderCode: result.orderCode,
    paymentMode: payment.selectedMxCreditMode || "mx-mercadoCC",
    outcome: result.outcome,
    authorizedSubmit: true,
  });
  await testInfo.attach("MX Order Evidence", {
    body: Buffer.from(JSON.stringify({
      market: "MX",
      environment: mxConfig.environment,
      sku,
      orderId: result.orderCode,
      paymentMode: payment.selectedMxCreditMode || "mx-mercadoCC",
      outcome: result.outcome,
      finalUrl: confirmation.finalUrl,
      responses: result.responses || [],
      authorizedSubmit: true,
      confirmationValidated: confirmation.confirmationValidated,
    }, null, 2)),
    contentType: "application/json",
  });
  console.log("MX_QST_REGISTERED_ORDER", JSON.stringify({ orderCode: result.orderCode, paymentMode: payment.selectedMxCreditMode || "mx-mercadoCC", outcome: result.outcome }));
});
