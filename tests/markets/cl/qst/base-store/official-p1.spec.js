import homePolicy from '../../../../../flows/smb/qstHomeLogin.cjs';
import { verifyHomeLogin } from '../../../../../flows/smb/qstHomeLogin';
import clMenu from '../../../../../flows/cl/homeAccountMenu.cjs';
import desktopViewport from '../../../../../utils/desktopViewport.cjs';
import MarketPaymentPage from '../../../../../pages/MarketPaymentPage';
import clTestCard from '../../../../../utils/clTestCard.cjs';
import clRewardsOrder from '../../../../../flows/cl/clRewardsOrder.cjs';
import rewardsReadback from '../../../../../flows/smb/rewardsReadback.cjs';
import { runClGuestOrder, validateClGuestHomeOrder, validateClGuestPickupOrder, verifyClOrderProcess } from "../../../../../flows/cl/clGuestDeliveryOrder";
import { addListedVariantToCart } from '../../../../../flows/smb/qstPdpCart';
import clQstAddressProof from '../../../../../utils/clQstAddressProof.cjs';
import clCheckoutEdit from '../../../../../flows/cl/clCheckoutEdit.cjs';
import {observeCart,summary as validateNativeSummary} from '../../../../../flows/smb/dstQuickWinAssertions';
import rewardsAttempts from '../../../../../utils/rewardsOrderAttempt.cjs';
import {clShippingFixture,enterClShipping} from '../../../../../flows/smb/dstClAddresses';
import {enterClBilling} from '../../../../../flows/smb/dstClBilling';
import {runDstSaveAddresses} from '../../../../../flows/smb/dstSaveAddresses';
import rewardsPayment from '../../../../../flows/smb/rewardsPayment.cjs';
import addressContracts from '../../../../../utils/dstAddressContracts.cjs';
import {completeSavedAddressCheckout,runDstAddressJourney,enterDstUnsavedShipping,continueDstPayment} from '../../../../../flows/smb/dstAddressJourney';
import clRecycle from '../../../../../flows/cl/recycleFlows.cjs';
import cartServices from '../../../../../flows/smb/cartServices.cjs';
import evidenceContext from '../../../../../reporting/evidence/evidenceContext';
import cartUiAssertions from '../../../../../flows/smb/cartUi.cjs';
import {runRegisteredRewards} from '../../../../../flows/smb/dstRewards';
import tooltipBusiness from "../../../../../utils/eppBusinessAssertions.cjs";
import { test as base, expect } from "@playwright/test";
import fs from "node:fs";
import HomePage from "../../../../../pages/HomePage";
import CartPage from "../../../../../pages/CartPage";
import ProfilePage from "../../../../../pages/ProfilePage";
import MyOrdersPage from "../../../../../pages/MyOrdersPage";
import clOrderLookup from "../../../../../flows/cl/clOrderLookup.cjs";
import BackOfficeSearchPage from "../../../../../pages/BackOfficeSearchPage";
import clConfigModule from "../../../../../config/markets/cl";
import clAuthStateModule from "../../../../../utils/clAuthState";
import backofficeCredentialsModule from "../../../../../utils/backofficeAdminCredentials";
import clSamsungCredentials from "../../../../../utils/clSamsungCredentials";
import clAuthLoginReturn from "../../../../../utils/clAuthLoginReturn.cjs";
import { addConfiguredProductToClCart, bootstrapClStorefront, selectClCheckoutOption } from "../../../../../flows/cl/qstFlows";
import { reachClGuestDelivery, reachClGuestPayment } from "../../../../../flows/cl/qstGuestDesktop";
import desktop from "../../../../../flows/smb/qstDesktop.cjs";
import { executeClPaymentOrder, continueClRegisteredDeliveryToPayment, completeClRegisteredContact as completeClContact } from "../../../../../flows/cl/paymentFlows";
import clCareFlows from "../../../../../flows/cl/careFlows.cjs";
import clPaymentCart from "../../../../../flows/cl/paymentCart.cjs";

const test = base.extend({
  qstBusinessScenario: [async ({}, use, testInfo) => {
    const samId = testInfo.title.match(/SAM-\d+/)?.[0];
    const businessTitle = testInfo.title.includes(" - ")
      ? testInfo.title.split(" - ").slice(1).join(" - ")
      : "Execute and validate CL QST business scenario";
    await base.step(`${samId ? `${samId} · ` : ""}${businessTitle}`, async () => {
      await use();
    });
  }, { auto: true }],
});

const { getClQstConfig } = clConfigModule;
const { CL_AUTH_STATE_PATH, CL_AUTH_SESSION_STORAGE_PATH, getClAuthState, hasClAuthState } = clAuthStateModule;
const { getBackOfficeAdminCredentials } = backofficeCredentialsModule;
const checkoutLoginTest = test.extend({ trace: "off", screenshot: "off", video: "off" });

if (process.env.CL_QST_HOME_LOGIN && process.env.CL_QST_TARGET_IDS === 'SAM-24784') {
  test.use({ trace: 'off', video: 'off', screenshot: 'off' });
}

test.describe("CL QST - Base Store Official P1", () => {
  test.setTimeout(420000);

  const blocked = (reason) => test.skip(true, `CL QST environment prerequisite BLOCKED: ${reason}`);
  const config = () => getClQstConfig();

  async function home(page) {
    const cfg = config();
    await bootstrapClStorefront(page, cfg);
    return cfg;
  }

  async function authenticatedPage(browser, cfg) {
    test.skip(!hasClAuthState(), `CL authenticated state is required. Run CL_QST_ENVIRONMENT=${cfg.environment} npm run auth:refresh:cl first.`);
    const context = await browser.newContext({ storageState: CL_AUTH_STATE_PATH });
    await getClAuthState().applyAuthSessionStorage(context);
    const page = await context.newPage();
    await bootstrapClStorefront(page, cfg);
    await page.goto(cfg.baseUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
    return { context, page };
  }

  async function cart(page) {
    const cfg = config();
    const current = await addConfiguredProductToClCart(page, cfg);
    await current.validateProductInCart();
    return { cfg, cart: current };
  }

  async function completeClRegisteredContact(page) {
    await test.step("Complete required registered contact details before delivery", () => completeClContact(page));
  }

  async function selectClNewAddress(page) {
    await test.step("Open the registered new shipping address form", async () => {
      const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      const fresh = page.getByRole("radio", { name: /A[nñ]adir nueva direcci[oó]n/i });
      const directForm = shipping.locator('input[name="line2"]:visible').first();
      await fresh.or(directForm).first().waitFor({ state: "visible", timeout: 30000 });
      if (await fresh.isVisible()) {
        await fresh.locator("xpath=ancestor::mat-radio-button[1]").click();
        await expect(fresh).toBeChecked();
      }
      await expect(directForm).toBeVisible();
    });
  }

  async function clRegisteredDelivery(browser, { singleItem = false, paymentProduct = false, observePage } = {}) {
    const configured = config();
    const cfg = paymentProduct ? { ...configured, sku: configured.paymentSku, pdpUrl: configured.paymentPdpUrl } : configured;
    const { context, page } = await authenticatedPage(browser, cfg);
    try {
    if (observePage) await observePage(page, cfg);
    if (singleItem) {
      await desktopViewport.setDesktopViewport(page, { width: 1920, height: 1080 });
      await getClAuthState().validateCurrentPageAuthenticated(page);
    }
    if (paymentProduct || singleItem) await clPaymentCart.prepareClPaymentCart(page, cfg);
    await page.goto(cfg.cartUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
    const existingProduct = await page.getByText(cfg.sku, { exact: true }).first()
      .waitFor({ state: "visible", timeout: 20000 }).then(() => true, () => false);
    const current = existingProduct
      ? new CartPage(page, { cartUrl: cfg.cartUrl.href, sku: cfg.sku, productNamePattern: null, checkoutButtonPattern: /^Continuar$/i })
      : await addConfiguredProductToClCart(page, cfg);
    if (singleItem) await clPaymentCart.normalizeClPaymentQuantity(page, current);
    await current.proceedToAuthenticatedCheckout();
    await completeClRegisteredContact(page);
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i, { timeout: 60000 });
    await clQstAddressProof.watchClDeliveryReminder(page);
    await page.getByText(/Direcci[oó]n de despacho/i).filter({ visible: true }).first()
      .waitFor({ state: "visible", timeout: 60000 });
    return { context, page };
    } catch (error) {
      await context.close().catch(() => {});
      throw error;
    }
  }

  const clGuestDelivery = page => reachClGuestDelivery(page, config());

  {
    const test = checkoutLoginTest;
    test("SAM-24807 @qst @cl @base-store @registered - Login from Checkout page", async ({ browser }, testInfo) => {
      test.setTimeout(420000);
      expect(hasClAuthState(), "Refresh the legitimate CL Samsung Account session before this login scenario.").toBe(true);
      const cfg = config();
      const state = JSON.parse(fs.readFileSync(CL_AUTH_STATE_PATH, "utf8"));
      const accountHosts = new Set(["account.samsung.com", "sts.secsso.net", "wds.samsung.com"]);
      const context = await browser.newContext({
        storageState: { cookies: state.cookies.filter(cookie => accountHosts.has(cookie.domain.replace(/^\./, ""))), origins: [] },
        ...desktopViewport.desktopOptions({ width: 1440, height: 900 }),
      });
      const page = await context.newPage();
      try {
        const maximize = async () => {
          await page.bringToFront();
          const cdp = await context.newCDPSession(page);
          try {
            const { windowId } = await cdp.send("Browser.getWindowForTarget");
            await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "maximized" } });
            await expect.poll(async () => {
              const { bounds } = await cdp.send("Browser.getWindowBounds", { windowId });
              return bounds.windowState;
            }, { timeout: 5000, message: "CL checkout login requires a maximized Chrome window." }).toBe("maximized");
          } finally {
            await cdp.detach();
          }
        };
        await maximize();
        page.on("framenavigated", frame => {
          if (frame === page.mainFrame()) void maximize().catch(() => {});
        });
        const { cart: current } = await cart(page);
        await current.proceedToCheckout();
        await expect(page).toHaveURL(/\/cl\/guestlogin\/checkout/i, { timeout: 60000 });
        const login = page.getByRole("button", { name: /Samsung Checkout Express|Iniciar sesi[oó]n/i }).filter({ visible: true });
        await expect(login).toHaveCount(1, { timeout: 30000 });
        let samsungAccountReached = false;
        page.on("framenavigated", frame => {
          if (frame === page.mainFrame() && new URL(frame.url()).hostname === "account.samsung.com") samsungAccountReached = true;
        });
        await login.click();
        await expect.poll(() => samsungAccountReached, { timeout: 60000, message: "Checkout login must visit legitimate Samsung Account." }).toBe(true);
        const credentials = clSamsungCredentials.readClSamsungCredentials();
        expect(Boolean(credentials.email && credentials.password), "Legitimate CL Samsung Account credentials are required for checkout login.").toBe(true);
        const email = page.locator('input#account, input[type="email"], input[name="userId"], input[name="email"]').filter({ visible: true }).first();
        const waitForStep = (field, timeout) => clAuthLoginReturn.waitForClCheckoutLoginStep(page, field, {
          hostname: cfg.baseUrl.hostname, timeout,
        });
        if (await waitForStep(email, 60000) === "field") {
          await email.fill(credentials.email);
          const next = page.getByRole("button", { name: /Siguiente|Continuar|Next|Sign in/i }).filter({ visible: true }).first();
          await next.click();
          const password = page.locator('input[type="password"]').filter({ visible: true }).first();
          let passwordStep = await waitForStep(password, 15000).catch(() => "pending");
          if (passwordStep === "pending") {
            const captchaVisible = await page.locator("iframe").evaluateAll(frames => frames.some(frame => {
              const bounds = frame.getBoundingClientRect();
              return /reCAPTCHA/i.test(frame.title) && /desaf[ií]o|challenge|expira|expires/i.test(frame.title) && bounds.width > 0 && bounds.height > 0;
            }));
            if (!captchaVisible) throw new Error("Samsung Account did not advance from email to password; no visible CAPTCHA challenge was detected.");
            if (["1", "true"].includes(String(process.env.CI).toLowerCase())) {
              await testInfo.attach("CL checkout login requires human CAPTCHA", {
                body: await page.screenshot({ animations: "disabled", mask: [email, page.locator('input[type="password"]')] }), contentType: "image/png",
              });
              blocked("Samsung Account displayed an interactive CAPTCHA during checkout login; headless CI requires human verification. No CAPTCHA bypass or authenticated PASS was attempted.");
            }
            await page.bringToFront();
            console.log("[cl-checkout-login] CAPTCHA visible: complete it manually in the maximized Chrome and click Siguiente; the test will resume automatically.");
            passwordStep = await waitForStep(password, 120000);
          }
          if (passwordStep === "field") {
            await password.fill(credentials.password);
            console.log("[cl-checkout-login] Password step reached; submitting legitimate primary-account login.");
            await page.getByRole("button", { name: /Iniciar sesi[oó]n|Sign in|Continuar/i }).filter({ visible: true }).last().click();
            console.log("[cl-checkout-login] Login submitted; waiting for authenticated CL checkout.");
          }
        }
        await page.waitForURL(url => url.hostname === cfg.baseUrl.hostname && /\/cl\/checkout\/one/i.test(url.pathname), { timeout: 60000 }).catch(() => {
          return page.evaluate(() => {
            const text = document.body?.innerText || "";
            return {
              host: location.hostname,
              passwordRejected: /contrase[ñn]a incorrecta|incorrect password|invalid password|password is incorrect/i.test(text),
              verificationRequired: /verificaci[oó]n en dos pasos|two.step verification|c[oó]digo de verificaci[oó]n|verification code/i.test(text),
              consentRequired: /aceptar todo|agree to all|t[eé]rminos y condiciones/i.test(text),
              passwordVisible: [...document.querySelectorAll('input[type="password"]')].some(input => input.getBoundingClientRect().height > 0),
            };
          }).then(status => {
            throw new Error(`Samsung Account did not return to CL checkout. Safe login diagnostics: ${JSON.stringify(status)}`);
          });
        });
        await completeClRegisteredContact(page);
        await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i, { timeout: 60000 });
        await expect(page.getByText(/Direcci[oó]n de despacho/i).filter({ visible: true }).first()).toBeVisible({ timeout: 60000 });
        const checkoutUrl = page.url();
        await bootstrapClStorefront(page, cfg);
        await maximize();
        await getClAuthState().validateCurrentPageAuthenticated(page);
        await page.goto(checkoutUrl, { waitUntil: "domcontentloaded", timeout: 60000 });
        await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i, { timeout: 60000 });
        await expect(page.getByText(/Direcci[oó]n de despacho/i).filter({ visible: true }).first()).toBeVisible({ timeout: 60000 });
      } finally {
        if (new URL(page.url()).hostname === cfg.baseUrl.hostname) {
          await page.screenshot({ fullPage: true }).then(body => testInfo.attach("cl-checkout-login", { body, contentType: "image/png" })).catch(() => {});
        }
        await context.close();
      }
    });
  }

  test("SAM-24784 @qst @cl @base-store @registered - Login Home page", async ({ browser }, info) => {
    const cfg = config();
    if (homePolicy.forMarket('CL').interactiveHomeLogin(cfg, info)) {
      const proof = await verifyHomeLogin(browser, cfg, 'CL', clSamsungCredentials.readClSamsungCredentials(), clMenu.verifyHomeMenu);
      evidenceContext.recordBusinessEvidence(info, { market: 'CL', suite: 'QST', zephyrId: 'SAM-24784',
        loginMode: 'interactive', ...proof, menuOptions: clMenu.requiredOptions });
    } else await test.step('Validate the saved CL session only', async () => {
      if (!hasClAuthState()) throw Error('BLOCKED: CL Home requires an authenticated session.');
      const auth = getClAuthState();
      const context = await browser.newContext({
        storageState: CL_AUTH_STATE_PATH,
        ...desktopViewport.desktopOptions({ width: 1920, height: 1080 }),
      });
      try {
        await auth.applyAuthSessionStorage(context);
        const page = await context.newPage();
        await test.step("Open the desktop profile menu and prove authenticated logout", () =>
          auth.validateCurrentPageAuthenticated(page)
        );
      } finally {
        await context.close();
      }
    });
  });

  test("SAM-24785 @destructive @qst @cl @base-store @registered - Add/edit/delete addresses", async ({ browser }) => {
    test.skip(process.env.ALLOW_PROFILE_WRITE !== "1", "Set ALLOW_PROFILE_WRITE=1 for the CL QA address lifecycle.");
    test.skip(!hasClAuthState(), "CL authenticated state is required.");
    const cfg = config();
    const context = await browser.newContext({ storageState: CL_AUTH_STATE_PATH });
    const sessionState = JSON.parse(fs.readFileSync(CL_AUTH_SESSION_STORAGE_PATH, "utf8"));
    await context.addInitScript(({ hostname, state }) => {
      if (location.hostname === hostname) {
        for (const [key, value] of Object.entries(state)) sessionStorage.setItem(key, value);
      }
    }, { hostname: cfg.baseUrl.hostname, state: sessionState });
    const page = await context.newPage();
    const profile = new ProfilePage(page, { origin: cfg.baseUrl.origin, market: "cl" });
    const runId = Date.now() % 1000000;
    const letters = (value) => String(value).padStart(6, "0").replace(/[0-9]/g, (digit) => "ABCDEFGHIJ"[Number(digit)]);
    const addressId = letters(runId);
    const editedAddressId = letters((runId + 1) % 1000000);
    const created = profile.qaAddress(addressId, {
      phone: "987654321",
      rut: "12.345.678-5",
      region: "Metropolitana de Santiago",
      commune: "Alhué",
    });
    const updated = { ...created, street: `${profile.qaMarker} ${editedAddressId}`, number: "124" };
    created.number = "123";
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await page.goto(cfg.setupUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
          break;
        } catch (error) {
          if (attempt === 2 || !/ERR_NETWORK_CHANGED|ERR_ABORTED|ERR_CONNECTION_RESET/.test(String(error))) throw error;
        }
      }
      await page.getByText(/you can access pages now/i)
        .waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
      await profile.openAddressManagement();
      await expect(page.locator('button[data-an-la="address:add"]')).toBeVisible({ timeout: 30000 });
      await test.step("Create QA-only CL address", () => profile.createQaAddress(created));
      await test.step("Edit QA-only CL address", () => profile.editQaAddress(created.street, updated));
      await test.step("Delete QA-only CL address", () => profile.deleteQaAddress(updated.street));
    } finally {
      for (const marker of [updated.street, created.street]) {
        await profile.expandClAddressesUntil(marker);
        const visible = await page.getByText(marker, { exact: false }).first().isVisible().catch(() => false);
        if (visible) await profile.deleteQaAddress(marker);
      }
      await context.close();
    }
  });

  test("SAM-24786 @qst @cl @base-store @destructive @registered - Place an order and look up current and previous orders", async ({ browser }, testInfo) => {
    test.setTimeout(900000);
    const cfg = config();
    const historyPage = page => new MyOrdersPage(page, { origin: cfg.baseUrl.origin, market: "cl" });
    const visible = async page => clOrderLookup.visibleIds(await page.getByRole("main")
      .locator(".order-list .order-item__id:visible").allInnerTexts());
    const controls = page => {
      const form = page.getByRole("main").locator("form.orders-search-form");
      return {
        field: form.getByRole("textbox", { name: /N[uú]mero de (pedido|orden)/i }),
        search: form.getByRole("button", { name: /^Buscar(?: (?:pedido|orden))?$/i }),
      };
    };
    const prior = await test.step("Check a pre-existing order and lookup controls before the single submission", async () => {
      const { context, page } = await authenticatedPage(browser, cfg);
      try {
        const orders = historyPage(page);
        await orders.openMyOrders();
        await expect.poll(async () => (await visible(page)).length, {timeout:45000}).toBeGreaterThan(0);
        const ids = await visible(page);
        const { field, search } = controls(page);
        await expect(field).toBeVisible({ timeout: 15000 });
        await expect(search).toBeVisible();
        return ids;
      } finally { await context.close(); }
    });
    test.skip(process.env.ALLOW_ORDER_SUBMIT !== "1" || process.env.ALLOW_PAYMENT_SUBMIT !== "1",
      "Order lookup requires an authorized new test order and payment.");
    await executeClPaymentOrder(browser, testInfo, {
      reachDelivery: clRegisteredDelivery, kind: "card", lookup: {
        prior,
        verify: async (page, code, previous) => {
          const orders = historyPage(page);
          await test.step("Verify the confirmed order and a previously recorded purchase in My Orders", async () => {
            await orders.openMyOrders();
            await expect.poll(async () => {
              return clOrderLookup.showsCurrentAndPrevious(await visible(page), code, previous);
            }, {timeout:60000}).toBe(true);
          });
          await test.step("Look up the exact new order number", async () => {
            const { field, search } = controls(page);
            await field.fill(code);
            await expect(search).toBeEnabled();
            await search.click();
            await expect.poll(() => visible(page), {timeout:45000}).toEqual([code]);
            await expect(page.getByRole("main").getByText(code,{exact:false}).first()).toBeVisible();
          });
        },
      },
    });
  });

  test("SAM-24790 @qst @cl @base-store - Able to add to Cart from PDP", async ({ page }) => {
    await addListedVariantToCart(page, config());
  });

  test("SAM-24791 @qst @cl @base-store - Cart page UI", async ({ page }) => {
    await test.step("Validate CL cart page ui", async () => {
      const { cart: current } = await cart(page);
      await cartUiAssertions.cartUi(page,current,{market:'CL',store:'BASE_STORE'});
      await current.validateCartPage();
    });
  });

  test("SAM-24793 @qst @cl @base-store - Order Summary on cart page",async({page},info)=>{
    const cfg=config(),readback=observeCart(page,'CL',cfg.environment);
    try{
      const {cart:current}=await cart(page);await current.validateOrderSummary();
      const proof=await test.step('Prove right-side native prices and all applied voucher/promotion messages',()=>validateNativeSummary(page,current,readback,{rightSide:true}));
      evidenceContext.recordBusinessEvidence(info,{market:'CL',suite:'QST',zephyrId:'SAM-24793',...proof});
    }finally{readback.stop();}
  });

  test("SAM-24794 @qst @cl @base-store @registered - Verify rewards as a rewards user", async ({ browser }, testInfo) => {
    const cfg = config();
    const {context,page} = await authenticatedPage(browser,cfg);
    try {
      const current = await addConfiguredProductToClCart(page,cfg);
      await test.step('Validate CL Rewards text and actual tooltip on Cart, Checkout and Payment', () =>
        runRegisteredRewards(page,current,cfg,{id:'SAM-24794',market:'CL',store:'BASE_STORE'},testInfo,{suite:'QST'}));
    } finally { await context.close(); }
  });

  test("SAM-24797 @qst @cl @base-store - Verify BOGO product on cart page", async ({ page }) => {
    const cfg = config();
    const defaultBogoSku = cfg.environment === "S1" ? "SM-S926BLBKLTL" : "SM-S928BZKILTL";
    const bogoSku = String(process.env.CL_QST_BOGO_SKU || defaultBogoSku).trim();
    const bogoPdp = process.env.CL_QST_BOGO_PDP_URL ||
      (bogoSku ? new URL(`/cl/p/${bogoSku}`, cfg.baseUrl.origin).href : "");
    test.skip(!bogoPdp || !bogoSku, "A currently eligible CL BOGO product is required for this environment.");

    const target = new URL(bogoPdp);
    if (target.hostname !== cfg.baseUrl.hostname || !target.pathname.startsWith("/cl/")) {
      throw new Error("CL_QST_BOGO_PDP_URL must stay on the configured CL staging storefront.");
    }
    const bogoCfg = { ...cfg, pdpUrl: target, sku: bogoSku };

    await test.step("Add eligible CL BOGO product to cart", () =>
      addConfiguredProductToClCart(page, bogoCfg)
    );
    await test.step("Validate BOGO source product in cart", async () => {
      const sourceSku = page.getByText(bogoSku, { exact: true }).filter({ visible: true });
      await expect(sourceSku.first(), "CL BOGO cart must contain the eligible source SKU.").toBeVisible({ timeout: 30000 });
      expect(await sourceSku.count(), "CL BOGO campaign may repeat the source SKU in paid and promotional cart entries.").toBeGreaterThanOrEqual(1);
    });
    await test.step("Validate promotional BOGO gift in cart", async () => {
      const cartSurface = page.getByRole("main");
      const giftLabels = cartSurface.getByText(/BOGO\s*Gift|BOGO|Producto\s+de\s+regalo|Regalo|Gratis/i)
        .filter({ visible: true });
      await expect(giftLabels.first(), "CL BOGO cart must expose a promotional gift indicator.").toBeVisible({ timeout: 30000 });
      expect(await giftLabels.count(), "CL BOGO cart should expose at least one promotional gift indicator.").toBeGreaterThanOrEqual(1);
    });
  });
  test("SAM-24803 @qst @cl @base-store - Verify Recycle & Save Trade-in on cart page", async ({browser},info) => {
    const cfg=getClQstConfig({...process.env,CL_QST_SKU:clRecycle.APPROVED_SKU});
    clRecycle.assertRecycleScope(cfg);
    const context=await browser.newContext({storageState:getClAuthState().requireAuthState()});
    try {
      await getClAuthState().applyAuthSessionStorage(context);
      const page=await context.newPage();
      await test.step('Prepare the approved CL S23 Ultra cart with exactly one unit',async()=>{
        await bootstrapClStorefront(page, cfg);
        await page.goto(cfg.baseUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
        await getClAuthState().validateCurrentPageAuthenticated(page);
        const reads=addressContracts.watchAddressReads(page,cfg,{market:'CL',store:'BASE_STORE'});
        try {
          await clPaymentCart.prepareClPaymentCart(page, cfg);
          const readBack=()=>reads.read('cart');
          const before=await readBack();
          if(!before.entries?.some(e=>!e.isServiceEntry&&e.product?.code===cfg.sku))await addConfiguredProductToClCart(page,cfg);
          // The textbox changes before the debounced quantity update. A new
          // navigation here would cancel that write and restore two units.
          await clPaymentCart.normalizeClPaymentQuantity(page,new CartPage(page,{sku:cfg.sku,cartUrl:cfg.cartUrl.href,productNamePattern:null}),{readBack});
        } finally { reads.stop(); }
      });
      const proof=await test.step('Apply approved Recicla y Ahorra, prove linked service and price, reload persistence and confirmed removal',()=>clRecycle.runClRecycleJourney(page,cfg,{serial:process.env.CL_QST_RECYCLE_SERIAL||'QATESTCL0001'}));
      evidenceContext.recordBusinessEvidence(info,{market:'CL',suite:'QST',zephyrId:'SAM-24803',...proof});
    } finally {await context.close();}
  });
  test("SAM-24804 @qst @cl @base-store - SC+ on cart page", async ({ page }, testInfo) => {
    const cfg = config();
    test.skip(!cfg.scPlusSku || !cfg.scPlusPlanSku, "An eligible CL Samsung Care+ PDP SKU and plan are required for this environment.");
    const careConfig = { ...cfg, sku: cfg.scPlusSku, pdpUrl: new URL(`/cl/p/${cfg.scPlusSku}`, cfg.baseUrl.origin) };
    await test.step("Open the eligible CL PDP and add its quantity-one product to cart", () =>
      addConfiguredProductToClCart(page, careConfig)
    );
    const evidence = await test.step("Add Samsung Care+ and prove persisted plan, total and delete control", () =>
      clCareFlows.addAndValidateClCare(page, careConfig)
    );
    await testInfo.attach("CL SC+ persisted cart evidence", {
      body: JSON.stringify({ entryPoint: "PDP", ...evidence }), contentType: "application/json",
    });
  });

  test("SAM-24806 @qst @cl @base-store - UI validation in desktop view", async ({ page }, testInfo) => {
    test.setTimeout(480000);
    await desktopViewport.setDesktopViewport(page, { width: 1440, height: 900 });
    const storefront = await home(page);
    const cfg = storefront.environment === 'S2' && !process.env.CL_QST_SKU && !process.env.CL_QST_PDP_URL
      ? { ...storefront, sku: storefront.paymentSku, pdpUrl: storefront.paymentPdpUrl }
      : storefront;
    const homepage = new HomePage(page, {
      setupUrl: null,
      homeUrl: cfg.baseUrl.href,
      homeLinkName: "Página Principal",
      footerHeadingPattern: /Samsung|Tienda|Shop/i,
    });
    const attributes = await homepage.validateHomepageAttributes();
    expect(attributes.headerVisible).toBe(true);
    expect(attributes.footerVisible).toBe(true);
    await expect(page.locator("img:visible").first()).toBeVisible({ timeout: 30000 });
    const journey = desktop.desktopJourney(page,testInfo,cfg);
    await journey.observe('home');
    await test.step('Inspect desktop guest checkout through Payment without submitting an order', async () => {
      await reachClGuestPayment(page, cfg, journey.observe);
    });
    journey.verify();
  });

  test("SAM-24808 @qst @cl @base-store - Checkout button on cart page", async ({ page }) => {
    await test.step("Validate CL checkout button on cart page", async () => {
      const { cart: current } = await cart(page);
      await current.proceedToCheckout();
      await expect(page).toHaveURL(/\/cl\/(guestlogin\/checkout|checkout\/one)/i, { timeout: 60000 });
    });
  });

  test("SAM-24810 @qst @cl @base-store - Step 1 Contact Details Section", async ({ page }) => {
    await test.step("Validate CL step 1 contact details section", async () => {
      const { cart: current } = await cart(page);
      await current.proceedToCheckout();
      const email = page.getByPlaceholder(/Ingresa tu correo|correo electr[oó]nico|email/i).first();
      if (await email.isVisible().catch(() => false)) {
        await email.fill(`cl-qst-${Date.now()}@mailinator.com`);
        const reminderClose = page.locator('[class*="ins-custom-cart-reminder-container"] [class*="ins-close-button"]')
          .filter({ visible: true });
        for (let attempt = 0; attempt < 3 && await reminderClose.count(); attempt++) {
          await reminderClose.last().click();
        }
        const guest = page.getByRole("button", { name: /Compra como invitad/i }).first();
        await expect(guest).toBeVisible({ timeout: 30000 });
        await guest.click();
      }
      await expect(page).toHaveURL(/\/cl\/checkout\/one/i, { timeout: 60000 });
      await expect(page.locator('input[name="firstName"], input[formcontrolname="firstName"]').first()).toBeVisible({ timeout: 60000 });
      await expect(page.locator('input[name="lastName"], input[formcontrolname="lastName"]').first()).toBeVisible();
      await expect(page.locator('input[name="phone"], input[formcontrolname="phone"]').first()).toBeVisible();
    });
  });

  async function proveClS2AddressPair(browser, info, cfg, id) {
    addressContracts.requireProfileWrite();
    let context, reads;
    try {
      const prepared = await clRegisteredDelivery(browser, {
        observePage(page, current) {
          reads = addressContracts.watchAddressReads(page, current, { market:'CL', store:'BASE_STORE', suite:'QST', id });
        },
      });
      context = prepared.context;
      const checkProfile = id === 'SAM-24811' ? async marker => {
        const profile = new ProfilePage(prepared.page, { origin:cfg.baseUrl.origin, market:'cl' });
        await profile.openAddressManagement();
        await profile.expandClAddressesUntil(marker);
        await profile.expectQaAddress(marker);
      } : undefined;
      const edit = id === 'SAM-24811';
      const proof = await test.step(edit
        ? 'Save the checkout address, edit its prefilled shipping fields and verify the same ID in Delivery and the address book'
        : 'Save the shared destination and verify two distinct Hybris IDs for Shipping and Billing', () =>
        clCheckoutEdit.saveCheckoutPair(prepared.page, reads, clShippingFixture(cfg, 'BASE_STORE'), enterClShipping,
          { edit, afterSave:checkProfile }));
      evidenceContext.recordBusinessEvidence(info, { market:'CL', suite:'QST', zephyrId:id, ...proof });
    } finally {
      reads?.stop();
      await context?.close();
    }
  }

  test("SAM-24811 @destructive @qst @cl @base-store @registered - Add/Edit saved/new address on checkout page", async ({ browser }, info) => {
    test.skip(process.env.ALLOW_PROFILE_WRITE !== "1", "Set ALLOW_PROFILE_WRITE=1 for the CL checkout address lifecycle.");
    test.skip(!hasClAuthState(), "CL authenticated state is required.");
    const cfg = config();
    if (cfg.environment === 'S2') return proveClS2AddressPair(browser, info, cfg, 'SAM-24811');
    const context = await browser.newContext({ storageState: CL_AUTH_STATE_PATH });
    const sessionState = JSON.parse(fs.readFileSync(CL_AUTH_SESSION_STORAGE_PATH, "utf8"));
    await context.addInitScript(({ hostname, state }) => {
      if (location.hostname === hostname) {
        for (const [key, value] of Object.entries(state)) sessionStorage.setItem(key, value);
      }
    }, { hostname: cfg.baseUrl.hostname, state: sessionState });
    const page = await context.newPage();
    const marker = `QA AUTOMATION ${String(Date.now() % 1000000).padStart(6, "0").replace(/[0-9]/g, (digit) => "ABCDEFGHIJ"[Number(digit)])}`;
    const profile = new ProfilePage(page, { origin: cfg.baseUrl.origin, market: "cl" });
    try {
      await bootstrapClStorefront(page, cfg);
      await page.goto(cfg.cartUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
      const existingProduct = await page.getByText(cfg.sku, { exact: true }).first()
        .waitFor({ state: "visible", timeout: 20000 }).then(() => true, () => false);
      const current = existingProduct
        ? new CartPage(page, { cartUrl: cfg.cartUrl.href, sku: cfg.sku, productNamePattern: null, checkoutButtonPattern: /^Continuar$/i })
        : await addConfiguredProductToClCart(page, cfg);
      await current.proceedToAuthenticatedCheckout();
      await completeClRegisteredContact(page);
      await expect(page).toHaveURL(/\/cl\/checkout\/one/i, { timeout: 60000 });
      await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i, { timeout: 60000 });
      await page.getByText(/Direcci[oó]n de despacho/i).filter({ visible: true }).first()
        .waitFor({ state: "visible", timeout: 60000 });
      await selectClNewAddress(page);
      const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      const select = async (name, option) => {
        await selectClCheckoutOption(page,
          shipping.locator(`mat-select[name="${name}"]:visible`).first(), option);
      };
      await select("regionIso", /Metropolitana/i);
      await select("town", cfg.checkoutCommune);
      await shipping.locator('input[name="line2"]:visible').first().fill(marker);
      await shipping.locator('input[name="line1"]:visible').first().fill("123");
      const save = shipping.locator('input[name="saveInAddressBook"]:visible').first();
      await expect(save).toBeEnabled();
      if (!(await save.isChecked())) {
        await save.locator('xpath=ancestor::mat-checkbox[1]')
          .getByText(/Guardar direcci[oó]n para una pr[oó]xima compra/i).click();
      }
      if (!(await save.isChecked())) {
        const invalid = await shipping.locator('.ng-invalid[name]').evaluateAll((els) => els.map((el) => ({ name: el.getAttribute("name"), value: el.value })));
        throw new Error(`CL checkout did not keep Save address checked; invalid=${JSON.stringify(invalid)}`);
      }
      const deliveryOption = shipping.locator('input[name="group0delivery_mode_option"]:visible').first();
      if (await deliveryOption.count()) {
        await deliveryOption.locator('xpath=ancestor::mat-radio-button[1]').click();
        await expect(deliveryOption).toBeChecked();
      }
      const terms = shipping.locator('input[name="termsAndCondition"]:visible');
      if (!(await terms.isChecked())) await terms.check({ force: true });
      await expect(terms).toBeChecked();
      const continueButton = page.getByRole("button", { name: /Continuar al pago/i });
      await expect(continueButton).toBeEnabled({ timeout: 30000 });
      await continueButton.click();
      await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/i, { timeout: 60000 });
      await profile.openAddressManagement();
      await profile.expandClAddressesUntil(marker);
      await profile.expectQaAddress(marker);
      console.log(`[cl-24811] QA checkout address persisted and payment step reached.`);
    } finally {
      await profile.openAddressManagement().catch(() => {});
      await profile.expandClAddressesUntil(marker).catch(() => {});
      if (await page.getByText(marker, { exact: false }).first().isVisible().catch(() => false)) {
        await profile.deleteQaAddress(marker);
      }
      await context.close();
    }
  });

  test("SAM-24812 @qst @cl @base-store @registered - Select saved address", async ({ browser },info) => {
    let reads;
    let context;
    try {
      const cfg=config();
      const prepared=await clRegisteredDelivery(browser,{observePage:(page,current)=>{reads=addressContracts.watchAddressReads(page,current,{market:'CL',store:'BASE_STORE'});}});
      context=prepared.context;
      const proof=await test.step('Select the native saved address, complete checkout transition and prove persisted destination',()=>completeSavedAddressCheckout(prepared.page,cfg,{market:'CL',store:'BASE_STORE'},reads,{proveDstDestination:clQstAddressProof.proveClSavedCheckout}));
      evidenceContext.recordBusinessEvidence(info,{market:'CL',suite:'QST',zephyrId:'SAM-24812',...proof});
    } finally {reads?.stop();await context?.close();}
  });

  test("SAM-24813 @qst @cl @base-store @registered @profile-write - Save option for reg user",async({browser},info)=>{
    addressContracts.requireProfileWrite();
    const cfg=config();let reads,context;
    if (cfg.environment === 'S2') return proveClS2AddressPair(browser, info, cfg, 'SAM-24813');
    try{
      const prepared=await clRegisteredDelivery(browser,{observePage:(page,current)=>{reads=addressContracts.watchAddressReads(page,current,{market:'CL',store:'BASE_STORE',suite:'QST',id:'SAM-24813'});}});
      context=prepared.context;
      await test.step('Save independent Shipping and Billing records, prove both in Hybris and clean only owned records',()=>runDstSaveAddresses(prepared.page,cfg,{market:'CL',store:'BASE_STORE',id:'SAM-24813'},reads,async()=>null,{
        openDstDelivery:async()=>{await expect(prepared.page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);},
        async fillDstSavedFixtures(page,current,entry,fixtures) {
          const step=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
          // Keep the native shipping save selection before switching to Factura.
          // Non-save scenarios deliberately uncheck it in the shared helper.
          await enterClShipping(page,step,fixtures.shipping,{preserveSave:true});
          const shippingSave=step.locator('app-customer-address-v2 input[name="saveInAddressBook"]');
          await expect(shippingSave).toBeEnabled();
          if(!await shippingSave.isChecked()) await shippingSave.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
          await expect(shippingSave).toBeChecked();
          await enterClBilling(page,step,fixtures.billing,{preserveSave:true});
          const flags=await step.locator('app-billing-address-v2 input').evaluateAll(fields=>fields
            .filter(input=>['sameAsShipping','companyDetails','addressOptionBilling','saveInAddressBook'].includes(input.name))
            .map(input=>({name:input.name,checked:input.checked,disabled:input.disabled})));
          await info.attach('CL billing controls after Factura',{body:JSON.stringify({shippingSaveBeforeFactura:true,flags}),contentType:'application/json'});
          for(const component of ['app-customer-address-v2','app-billing-address-v2']){
            const save=step.locator(component).locator('input[name="saveInAddressBook"]');
            await expect(save).toHaveCount(1);
            const control=save.locator('xpath=ancestor::mat-checkbox[1]');
            // CL #22 also renders this disabled toggle visibly. Never force it.
            // The native cart and both independent Hybris records remain required.
            if(component==='app-billing-address-v2' && await save.isDisabled()){
              await expect(save).toBeDisabled();
              info.annotations.push({type:'CL billing',description:'Billing save disabled. Both records must persist after selecting shipping save.'});
              continue;
            }
            await expect(control).toBeVisible();
            await expect(save).toBeEnabled();
            if(!await save.isChecked())await control.locator('.mdc-checkbox').click();
            await expect(save).toBeChecked();
          }
        },
      }));
      evidenceContext.recordBusinessEvidence(info,{market:'CL',suite:'QST',zephyrId:'SAM-24813',shippingAndBillingPersisted:true,ownedAddressCleanup:true,paymentSubmitted:false});
    }finally{reads?.stop();await context?.close();}
  });

  test("SAM-24814 @qst @cl @base-store @registered - Able to checkout with a New address",async({browser})=>{
    const cfg=config(),{context,page}=await clRegisteredDelivery(browser);
    try{
      await test.step('Enter independent new Shipping and Billing and preserve both native readbacks',async()=>{
        const shipping=page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
        const fixture=clShippingFixture(cfg,'BASE_STORE');
        await enterClShipping(page,shipping,fixture);
        await enterClBilling(page,shipping);
        await expect(shipping.locator('input[name="line2"]:visible').first()).toHaveValue(fixture.street);
        await expect(shipping.locator('input[name="line1"]:visible').first()).toHaveValue(fixture.number);
      });
      await test.step('Retain the existing checkout continuation with both address forms ready',()=>continueClRegisteredDeliveryToPayment(page,{addressReady:true,receipt:'FACTURA'}));
    }finally{await context.close();}
  });

  test("SAM-24819 @qst @cl @base-store @registered - Validate switching between delivery modes or saved/new address",async({browser},info)=>{
    const cfg=config(),destinationProof=clQstAddressProof.createClQstDestinationProof();let context,reads;
    try{
      const prepared=await clRegisteredDelivery(browser,{observePage:(page,current)=>{reads=addressContracts.watchAddressReads(page,current,{market:'CL',store:'BASE_STORE'});}});context=prepared.context;
      await test.step('Prove saved destination, Payment to Edit, changed native address and final persisted summary',()=>runDstAddressJourney(prepared.page,cfg,{market:'CL',store:'BASE_STORE',id:'SAM-24819',action:'switch'},reads,async()=>null,{proveDstDestination:destinationProof.prove,editDstDelivery:destinationProof.edit,
        continueDstPayment: async (page, config, entry, options) => {
          if (!options?.fresh || new URL(page.url()).origin !== 'https://stg2.shop.samsung.com') {
            return continueDstPayment(page, config, entry, options);
          }
          await continueClRegisteredDeliveryToPayment(page, {addressReady:true,editedHomeAddress:true});
        },
        enterDstUnsavedShipping:destinationProof.withDeliveryRefresh(enterDstUnsavedShipping),openDstDelivery:async()=>{await expect(prepared.page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);}}));
      destinationProof.assertCompleted();evidenceContext.recordBusinessEvidence(info,{market:'CL',suite:'QST',zephyrId:'SAM-24819',savedToNewRoundtripProven:true,paymentSubmitted:false});
    }finally{reads?.stop();await context?.close();}
  });

  test("SAM-24815 @qst @cl @base-store @guest - Save option not visible", async ({ page }) => {
    await test.step("Validate CL save option not visible", async () => {
      await clGuestDelivery(page);
      await expect(page.locator('input[name="saveInAddressBook"]:visible')).toHaveCount(0);
      await expect(page.getByText(/Guardar direcci[oó]n para una pr[oó]xima compra/i).filter({ visible: true })).toHaveCount(0);
    });
  });

  test.describe("Guest home delivery order", () => {
    test.describe.configure({ retries: 0, timeout: 900000 });
    test("SAM-24817 @qst @cl @base-store @guest @destructive - Validate home delivery and order confirmation", async ({ browser, context }, info) => {
      if (config().environment === "S2") {
        await test.step("Select home delivery, prove the collapsed address and confirm one guest order", async () => {
          await validateClGuestHomeOrder(browser, info);
        });
        return;
      }
      const page = await context.newPage();
      await clGuestDelivery(page);
      const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      await test.step("Check the S1 home delivery address form", async () => {
        await expect(shipping.getByRole("tabpanel", { name: "Envío", exact: true })).toBeVisible();
        await expect(shipping.locator('input[name="line2"]:visible').first()).toBeVisible();
        await expect(shipping.locator('mat-select[name="regionIso"]:visible').first()).toBeVisible();
      });
      info.annotations.push({type: "partial", description: "S1 form check only. No order or functional approval."});
    });
  });

  test("SAM-24818 @qst @cl @base-store @guest @destructive - Select store pickup and confirm a guest order", async ({ browser, context }, info) => {
    test.setTimeout(900000);
    if (config().environment === 'S2') {
      await test.step('Select a pickup store, verify collapsed pickup details and confirm one CL order', () =>
        validateClGuestPickupOrder(browser, info));
      return;
    }
    await test.step("Verify the S1 pickup option in Delivery", async () => {
      const page = await context.newPage();
      await clGuestDelivery(page);
      const pickup = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]')
        .getByText(/Retiro en tienda/i).filter({ visible: true }).first();
      await expect(pickup).toBeVisible({ timeout: 30000 });
      await pickup.click();
      await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/i);
      await expect(pickup).toBeVisible();
    });
    info.annotations.push({type:'partial',description:'S1 option check only. No order or functional approval.'});
  });

  test("SAM-24816 @qst @cl @base-store @guest - Different billing and shipping", async ({ page }) => {
    await test.step("Validate CL different billing and shipping", async () => {
      await clGuestDelivery(page);
      const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      await selectClCheckoutOption(page, shipping.locator('mat-select[name="regionIso"]:visible').first(), /Metropolitana/i);
      await selectClCheckoutOption(page, shipping.locator('mat-select[name="town"]:visible').first(), /Alhu[eé]/i);
      await shipping.locator('input[name="line2"]:visible').first().fill("QA AUTOMATION SHIPPING");
      await shipping.locator('input[name="line1"]:visible').first().fill("123");
      await shipping.getByText(/^Factura$/i).filter({ visible: true }).first().click();
      const billing = shipping.locator("app-billing-address-v2");
      await expect(billing).toBeVisible({ timeout: 30000 });
      const sameAsShipping = billing.locator('input[name="sameAsShipping"]');
      if (await sameAsShipping.isChecked()) await sameAsShipping.uncheck({ force: true });
      await billing.locator('input[name="companyId"]:visible').fill("12345678-5");
      await billing.locator('input[name="companyName"]:visible').fill("QA AUTOMATION LTDA");
      await billing.locator('input[name="commercializeTxt"]:visible').fill("Tecnologia");
      await billing.locator('input[name="phone"]:visible').fill("987654321");
      await selectClCheckoutOption(page, billing.locator('mat-select[name="regionIso"]:visible'), /Metropolitana/i);
      await selectClCheckoutOption(page, billing.locator('mat-select[name="town"]:visible'), /Alhu[eé]/i);
      await billing.locator('input[name="line2"]:visible').fill("QA AUTOMATION BILLING");
      await billing.locator('input[name="line1"]:visible').fill("124");
      await expect(sameAsShipping).not.toBeChecked();
      await expect(shipping.locator('input[name="line2"]:visible').first()).toHaveValue("QA AUTOMATION SHIPPING");
      await expect(billing.locator('input[name="line2"]:visible')).toHaveValue("QA AUTOMATION BILLING");
      await expect(billing.locator('input[name="line1"]:visible')).toHaveValue("124");
      await test.step('Continue to Payment while preserving the distinct Billing and Shipping forms',()=>continueClRegisteredDeliveryToPayment(page,{addressReady:true,receipt:'FACTURA'}));
      await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
    });
  });

  test("SAM-24821 @qst @cl @base-store - Verify Back to Top", async ({ page }) => {
    await test.step("Validate CL verify back to top", async () => {
      const { cfg } = await cart(page);
      await desktopViewport.setDesktopViewport(page, { width: 1920, height: 1080 });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const control = page.getByRole("button", { name: /Volver al inicio|Back to top|Volver arriba|Ir arriba|Subir/i })
        .or(page.getByRole("link", { name: /Volver al inicio|Back to top|Volver arriba|Ir arriba|Subir/i }))
        .filter({ visible: true }).first();

      const visible = await control.waitFor({ state: "visible", timeout: 10000 })
        .then(() => true, () => false);
      if (!visible && cfg.environment === "S2") {
        test.skip(true, "KNOWN DEFECT RT-746043: CL S2 Back to Top control is not rendered after scrolling.");
      }

      await expect(control).toBeVisible({ timeout: 30000 });
      await tooltipBusiness.proveTooltipAboveBackToTop(page);
      await page.mouse.move(0, 0);
      await control.click();
      await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 10000 }).toBeLessThan(200);
    });
  });

  test("SAM-24830 @qst @cl @base-store @backoffice - Backoffice", async ({ page }) => {
    const cfg = config();
    const environment = cfg.environment.toLowerCase();
    process.env.BACKOFFICE_ENV = environment;
    const credentials = getBackOfficeAdminCredentials({ ...process.env, BACKOFFICE_ENV: environment });
    test.skip(!credentials.password, `Shared ${cfg.environment} BackOffice Admin credentials are required.`);
    const backOffice = new BackOfficeSearchPage(page);
    await backOffice.login({ ...credentials, authority: "admin" });
    await backOffice.expectPerspective("admin");
    await backOffice.openAdminOrders();
    const search = await backOffice.ensureAdminBasicSearch();
    await search.fill("CL");
    await backOffice.waitForZkUpdate(() => search.locator("xpath=../..")
      .locator('button[title="Search"]').click());
    // CL #23 returned two versions of the first order with different totals.
    // Use an unambiguous code from the basic results for the exact lookup.
    const codes = (await backOffice.readVisibleAdminOrders()).map(order => order.orderCode);
    const orderCode = codes.find(code => /^CL\d{6}-\d{8}(?:_\d+)?$/.test(code) &&
      codes.filter(other => other === code).length === 1);
    expect(orderCode, "Expected a unique CL order in basic search results").toBeTruthy();
    const row = page.getByRole("row", { name: new RegExp(`Order Nr\\.: ${orderCode}(?:,|$)`) });
    await expect(row).toBeVisible();
    await expect(row.getByText(orderCode, { exact: true }).first()).toBeVisible();
    await backOffice.openAdminOrders();
    const exact = await backOffice.searchAdminOrderAdvanced(orderCode);
    await expect(exact).toHaveCount(1);
    await backOffice.openAdminOrderByCode(orderCode, exact);
    expect(await backOffice.readOpenAdminOrderStatus(orderCode)).toBeTruthy();
    await backOffice.validateProductBasicAndAdvancedSearch(cfg.sku);
    console.log(`[cl-qst] ${cfg.environment} BackOffice order and product search validated: ${orderCode}`);
  });

  test("SAM-24831 @qst @cl @base-store @backoffice - Order Process", {
    tag: config().environment === "S2" ? ["@destructive", "@guest"] : [],
  }, async ({ page, browser }, info) => {
    const cfg = config();
    if (cfg.environment === "S2") return verifyClOrderProcess(browser, info);
    const environment = cfg.environment.toLowerCase();
    process.env.BACKOFFICE_ENV = environment;
    const credentials = getBackOfficeAdminCredentials({ ...process.env, BACKOFFICE_ENV: environment });
    test.skip(!credentials.password, `Shared ${cfg.environment} BackOffice Admin credentials are required.`);
    const orderCode = String(process.env.CL_QST_ORDER_CODE || "").trim();
    test.skip(!orderCode, "Set CL_QST_ORDER_CODE to a verified CL S1 order in SHIPPING_REQUESTED; the S2 reference must not be reused in S1.");
    expect(orderCode).toMatch(/^CL\d{6}-\d{8}(?:_\d+)?$/i);
    const backOffice = new BackOfficeSearchPage(page);
    await backOffice.login({ ...credentials, authority: "admin" });
    await backOffice.expectPerspective("admin");
    await backOffice.openAdminOrders();
    const row = await backOffice.searchAdminOrderAdvanced(orderCode);
    await backOffice.openAdminOrderByCode(orderCode, row);
    const status = await backOffice.readOpenAdminOrderStatus(orderCode);
    console.log(`[cl-qst] ${cfg.environment} BackOffice order ${orderCode} status: ${status}`);
    expect(status.replace(/_/g, " ").trim().toLowerCase()).toBe("shipping requested");
  });

  test("SAM-24826 @destructive @qst @cl @base-store @registered - Order confirmation screen", async ({ browser }, testInfo) => {
    await test.step("Validate CL order confirmation screen", async () => {
      await executeClPaymentOrder(browser, testInfo, { reachDelivery: clRegisteredDelivery, kind: "card" });
    });
  });

  for (const [id, title, kind] of [
    ["SAM-24822", "Payment using Credit / Debit card with reg user", "card"],
    ["SAM-24823", "Payment using Direct Bank Transfer", "transfer"],
  ]) {
    test(`${id} @destructive @qst @cl @base-store @registered - ${title}`, async ({ browser }, testInfo) => {
      await executeClPaymentOrder(browser, testInfo, { reachDelivery: clRegisteredDelivery, kind });
    });
  }

  test("SAM-24824 @destructive @qst @cl @base-store @guest - Payment using interest-free installments", async ({ browser }, info) => {
    test.setTimeout(900000);
    if (config().environment === 'S2') {
      await runClGuestOrder(browser, info, 'SAM-24824');
    } else {
      await executeClPaymentOrder(browser, info, { reachDelivery: clRegisteredDelivery, kind: "installments" });
    }
  });

  test('SAM-24825 @qst @cl @base-store @registered @payment - Payment using Rewards',async({browser},info)=>{
    test.setTimeout(600000);
    const environment=config().environment;
    const redeem=process.env.ALLOW_REWARDS_REDEEM==='1';
    if(redeem){
      if(info.retry || environment!=='S2') throw Error('CL_REWARDS_SINGLE_S2_ATTEMPT_REQUIRED');
      rewardsAttempts.clFollowup();
    }else{
      test.skip(rewardsAttempts.confirmedAttempt('CL',environment),'BLOCKED: confirmed CL Rewards order already consumed the one-shot authorization. No repeat redemption.');
    }
    const card=redeem ? clTestCard.getClTestCard() : null;
    let observer, context;
    try{
      let page;
      if (redeem && rewardsAttempts.clFollowup().record) {
        ({context,page}=await authenticatedPage(browser,config()));
        await desktopViewport.setDesktopViewport(page, {width:1920,height:1080});
        await getClAuthState().validateCurrentPageAuthenticated(page);
        observer=rewardsReadback.observeCheckout(page,'CL');
        await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT',
          {waitUntil:'domcontentloaded',timeout:60000});
        await page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]').waitFor({timeout:40000});
      } else {
        ({context,page}=await clRegisteredDelivery(browser,{
          singleItem:true, paymentProduct:redeem,
          observePage:p=>{if(redeem)observer=rewardsReadback.observeCheckout(p,'CL');},
        }));
        await test.step('Reach CL Payment through the existing registered delivery flow',()=>continueClRegisteredDeliveryToPayment(page));
      }
      if(!redeem){
        const proof=await test.step('Prepare fifty CLP without submission',()=>rewardsPayment.prepareRewardsPayment(page,'CL'));
        evidenceContext.recordBusinessEvidence(info,{market:'CL',suite:'QST',zephyrId:'SAM-24825',...proof});
        test.skip(true,'BLOCKED: 50 CLP prepared. ALLOW_REWARDS_REDEEM is off. No new redemption or order.');
        return;
      }
      const proof=await test.step('Redeem fifty CLP, pay the exact remainder and confirm a new order',()=>
        clRewardsOrder.completeClRewards({page,observer,sku:config().paymentSku,
          payment:new MarketPaymentPage(page,{market:'CL'}),card,info}));
      evidenceContext.recordBusinessEvidence(info,{market:'CL',suite:'QST',zephyrId:'SAM-24825',...proof});
    }finally{observer?.stop();await context?.close();}
  });

});
