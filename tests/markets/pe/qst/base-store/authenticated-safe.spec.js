import { expect, test } from "@playwright/test";
import { completePeRegisteredCardOrder } from "../../../../../flows/pe/registeredCardOrder";
import holds from "../../../../../utils/qstSubmissionHold.cjs";
import historyProof from "../../../../../utils/peCurrentPrevious.cjs";
import MyOrdersPage from "../../../../../pages/MyOrdersPage";
import peAuthStateModule from "../../../../../utils/peAuthState";
import peConfigModule from "../../../../../config/markets/pe";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext";
import peEvidenceMetadata from "../../../../../utils/qstPeEvidenceMetadata";
import peOrderHistory from "../../../../../flows/pe/orderHistory.cjs";

const {
  PE_AUTH_STATE_PATH,
  getPeAuthState,
  hasPeAuthState,
} = peAuthStateModule;
const { getPeQstConfig } = peConfigModule;
const { recordBusinessEvidence } = evidenceContext;
const { getPeQstEvidenceMetadata } = peEvidenceMetadata;

import homeLogin from '../../../../../flows/pe/qstHomeLogin.cjs';
import primary from '../../../../../utils/pePrimaryCredentials.cjs';
import { verifyHomeLogin } from '../../../../../flows/smb/qstHomeLogin';

if (process.env.PE_QST_HOME_LOGIN && process.env.PE_QST_TARGET_IDS === 'SAM-25055') {
  test.use({ trace: 'off', video: 'off', screenshot: 'off' });
}

test("SAM-25055 @qst @pe @base-store @safe @registered - Login Home page", async ({ browser }, testInfo) => {
  test.setTimeout(420000);
  recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata("SAM-25055"));

  const config = getPeQstConfig();
  if (homeLogin.interactiveHomeLogin(config, testInfo)) {
    const proof = await verifyHomeLogin(browser, config, 'PE', primary.resolveRuntimeCredentials());
    recordBusinessEvidence(testInfo, { ...getPeQstEvidenceMetadata('SAM-25055'), loginMode: 'interactive', ...proof });
  } else {
    if (!hasPeAuthState()) throw Error('BLOCKED: PE Home requires an authenticated session.');
    const auth = getPeAuthState();
    const context = await browser.newContext({ storageState: PE_AUTH_STATE_PATH });
    try {
      await auth.applyAuthSessionStorage(context);
      const page = await context.newPage();
      await test.step("Validate authenticated PE storefront session", async () => {
        await auth.validateAuthenticatedSession(page);
      });

      const finalUrl = new URL(page.url());
      expect(finalUrl.hostname).toBe(config.baseUrl.hostname);
      expect(finalUrl.pathname.toLowerCase()).toBe("/pe/");

      testInfo.annotations.push({
        type: "qst-reuse-note",
        description: "Restored authenticated PE session is validated on Home. This reuses the proven ST2 auth-state pattern; refresh/export remains a legitimate human-auth bootstrap, not an SSO bypass.",
      });
    } finally { await context.close(); }
  }
});

test.describe("PE QST - authenticated safe reuse", () => {
  test.describe.configure({ timeout: 180000 });
  test.use({ storageState: hasPeAuthState() ? PE_AUTH_STATE_PATH : undefined });

  test.beforeEach(async ({ context }) => {
    test.skip(!process.env.PE_STOREFRONT_URL, "PE_STOREFRONT_URL is required for PE authenticated QSTs.");
    test.skip(
      !hasPeAuthState(),
      "Authenticated PE state is required in the dedicated ignored PE auth artifacts."
    );
    const auth = getPeAuthState();
    await auth.applyAuthSessionStorage(context);
  });

  test("SAM-25057 @qst @pe @base-store @destructive @registered - Place an order and look up current and previous orders", async ({page}, testInfo) => {
    test.setTimeout(540000);
    const id = "SAM-25057";
    const config = getPeQstConfig();
    const auth = getPeAuthState();
    const orders = new MyOrdersPage(page, {origin:config.baseUrl.origin, market:"pe"});
    const hold = holds.submissionHold("PE", config.environment, id);
    recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata(id));
    hold.assertClear();
    const prior = await test.step("Identify an existing order in this PE account before checkout", async () => {
      await auth.validateAuthenticatedSession(page);
      await page.keyboard.press("Escape");
      const history = await peOrderHistory.openPeOrderHistory(page, orders);
      const codes = historyProof.codes(history);
      if (!codes.length) throw Error("BLOCKED: PE previous order required for SAM-25057");
      await expect.poll(async () => historyProof.visiblePrevious(codes, await orders.visibleOrderCodes()),
        {timeout:45000}).toBeTruthy();
      return codes;
    });
    test.skip(process.env.ALLOW_ORDER_SUBMIT !== "1" || process.env.ALLOW_PAYMENT_SUBMIT !== "1",
      "Order history checked. The official journey requires both order and payment authorization.");
    const receipt = await test.step("Place one registered card order and verify its receipt and cart identity", () =>
      completePeRegisteredCardOrder(page, config, { id, hold }));
    recordBusinessEvidence(testInfo, receipt);
    const code = receipt.orderCode.split("_")[0];
    await test.step("Verify the new and a pre-existing order in My Orders", async () => {
      await page.keyboard.press("Escape");
      const history = await peOrderHistory.openPeOrderHistory(page, orders);
      await expect.poll(async () => historyProof.hasBoth(prior, history, await orders.visibleOrderCodes(), code),
        {timeout:45000}).toBe(true);
    });
    await test.step("Search for the just-confirmed order using Buscar pedido", async () => {
      const main = page.getByRole("main");
      const field = main.getByRole("textbox", {name:/Número de pedido/i});
      await field.fill(code);
      const action = main.getByRole("button", {name:/Buscar pedido/i});
      await expect(action).toBeEnabled();
      await action.click();
      await expect.poll(async () => historyProof.onlyMatch(await orders.visibleOrderCodes(),code),
        {timeout:45000}).toBe(true);
      await expect(main.getByText(code,{exact:false}).first()).toBeVisible();
    });
    hold.confirmed(receipt.orderCode);
    recordBusinessEvidence(testInfo, {orderCode:receipt.orderCode, previousOrderVisible:true, lookupVerified:true});
  });
});
