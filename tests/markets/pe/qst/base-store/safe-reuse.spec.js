import desktopViewport from '../../../../../utils/desktopViewport.cjs';
import { verifyPeHomeOrder } from '../../../../../flows/pe/homeDeliveryOrder';
import { addListedVariantToCart } from '../../../../../flows/smb/qstPdpCart';
import {observeCart,summary as validateNativeSummary} from '../../../../../flows/smb/dstQuickWinAssertions';
import {cartDetails} from '../../../../../flows/smb/dstSummaryScenarios';
import {assertPeBilling} from '../../../../../flows/smb/dstPeAddresses';
import cartUiAssertions from '../../../../../flows/smb/cartUi.cjs';
import desktop from '../../../../../flows/smb/qstDesktop.cjs';
import { test, expect } from "@playwright/test";
import HomePage from "../../../../../pages/HomePage";
import GuestLoginPage from "../../../../../pages/GuestLoginPage";
import peConfigModule from "../../../../../config/markets/pe";
import storefrontAccess from "../../../../../flows/smb/storefrontAccess";
import cartPresentation from "../../../../../flows/smb/cartPresentation";
import evidenceContext from "../../../../../reporting/evidence/evidenceContext";
import peEvidenceMetadata from "../../../../../utils/qstPeEvidenceMetadata";
import { testData } from "../../../../../utils/testData";
import {
  addConfiguredProductToPeCart,
  reachPeGuestDelivery,
  reachPeGuestPayment,
} from "./peQstFlows";

const { getPeQstConfig } = peConfigModule;
const { openStorefront } = storefrontAccess;
const { inspectAvailableServices, validateCartItemPresentation } = cartPresentation;
const { recordBusinessEvidence } = evidenceContext;
const { getPeQstEvidenceMetadata } = peEvidenceMetadata;

function requirePeStorefront(resolve = getPeQstConfig) {
  test.skip(
    !process.env.PE_STOREFRONT_URL,
    "Set PE_STOREFRONT_URL to the verified PE storefront root, for example an https URL ending in /pe/."
  );
  return resolve();
}

function requirePeProductConfig(resolve = getPeQstConfig) {
  const config = requirePeStorefront(resolve);
  test.skip(
    !config.sku || !config.pdpUrl,
    "A verified PE product is required before running product/cart reuse tests."
  );
  return config;
}

function recordOfficialEvidence(testInfo, zephyrId) {
  recordBusinessEvidence(testInfo, getPeQstEvidenceMetadata(zephyrId));
}

test("SAM-25079 @qst @pe @base-store @safe @reuse - UI validation in desktop view", async ({ page }, testInfo) => {
  test.setTimeout(480000);
  const base = requirePeProductConfig();
  const config = base.environment === 'S2' && base.sku === peConfigModule.PROVEN_PE_QST_ST2_SKU &&
    !process.env.PE_QST_PDP_URL && !base.guestDeliveryModeCode
    ? { ...base, guestDeliveryModeCode:'pe-NORMAL2-0to1KG' } : base;
  await desktopViewport.setDesktopViewport(page, {width:1440,height:900});
  const journey = desktop.desktopJourney(page,testInfo,config);
  recordOfficialEvidence(testInfo, "SAM-25079");

  await test.step("Open PE storefront in desktop context", () =>
    openStorefront(page, {
      baseUrl: config.baseUrl,
      setupUrl: config.setupUrl,
      expectedMarket: "PE",
    })
  );

  const home = new HomePage(page, {
    setupUrl: null,
    homeUrl: config.baseUrl.href,
    footerHeadingPattern: /Tienda|Shop/i,
  });
  await test.step("Validate desktop header and footer", async () => {
    const attributes = await home.validateHomepageAttributes();
    expect(attributes.headerVisible).toBe(true);
    expect(attributes.footerVisible).toBe(true);
  });

  await journey.observe('home');
  await reachPeGuestPayment(page,config,{observeDesktop:journey.observe});
  journey.verify();
});

test("SAM-25061 @qst @pe @base-store @safe @reuse - Able to add to Cart from PDP", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const config = requirePeProductConfig();
  recordOfficialEvidence(testInfo, "SAM-25061");

  await addListedVariantToCart(page, config);
});

test("SAM-25062 @qst @pe @base-store @safe @reuse - Cart page UI baseline", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const config = requirePeProductConfig();
  recordOfficialEvidence(testInfo, "SAM-25062");

  const cart = await test.step("Prepare PE cart with controlled product", () =>
    addConfiguredProductToPeCart(page, config)
  );
  await test.step("Validate cart item presentation", async () => {
    await cart.validateProductInCart();
    await validateCartItemPresentation(page, {
      sku: config.sku,
      currencyPattern: /S\/\s*[\d,.]+/,
    });
  });
  await test.step('Prove all seven official Cart UI clauses',()=>cartUiAssertions.cartUi(page,cart,{market:'PE',store:'BASE_STORE'}));
  const summary = await test.step("Validate order summary", () => cart.validateOrderSummary());
  const services = await test.step("Inspect available cart services", () => inspectAvailableServices(page));
  await test.step("Validate cart footer", () => cart.validateCartFooter());

  expect(summary.subtotal).toBeTruthy();
  expect(summary.total).toBeTruthy();

  testInfo.annotations.push({
    type: "qst-cart-services",
    description: services.visible ? "Available services are visible for the configured product." : "No available service was visible for the configured product; official criterion is services if any.",
  });
  testInfo.annotations.push({
    type: "qst-reuse-note",
    description: "SKU, item price, thumbnail, order summary and footer are asserted. Native information icons and loaded thumbnail are now asserted by the shared seven-clause contract.",
  });
});

test("SAM-25064 @qst @pe @base-store @safe @reuse - Order Summary on cart page", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const config = requirePeProductConfig(peConfigModule.getPeSummaryConfig);
  recordOfficialEvidence(testInfo, "SAM-25064");

  const readback=observeCart(page,'PE',config.environment);
  try{
  const cart = await test.step("Prepare PE cart with controlled product", () =>
    addConfiguredProductToPeCart(page, config)
  );
  const summary = await test.step("Validate cart order summary totals", () => cart.validateOrderSummary());
  expect(summary.subtotal).toBeTruthy();
  expect(summary.total).toBeTruthy();

  await test.step('Prove right-side native prices, Savings, coupon field, available coupons and information copy',async()=>{
    const proof=await validateNativeSummary(page,cart,readback,{rightSide:true});
    await cartDetails(page,readback,'PE');recordBusinessEvidence(testInfo,proof);
  });
  }finally{readback.stop();}
});

test("SAM-25081 @qst @pe @base-store @safe @reuse - Checkout button on cart page", async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const config = requirePeProductConfig();
  recordOfficialEvidence(testInfo, "SAM-25081");

  const cart = await test.step("Prepare PE cart with controlled product", () =>
    addConfiguredProductToPeCart(page, config)
  );
  await test.step("Validate checkout CTA", () => cart.validateCheckoutButton());
  await test.step("Continue from cart to checkout", () => cart.proceedToCheckout());
});

test("SAM-25080 @qst @pe @base-store @safe @reuse - Login from Checkout page", async ({ page, browser }, testInfo) => {
  test.setTimeout(300000);
  const config = getPeQstConfig();
  if (!config.sku || !config.pdpUrl) throw Error("PE_CHECKOUT_PRODUCT_REQUIRED");
  recordOfficialEvidence(testInfo, "SAM-25080");

  const cart = await test.step("Prepare PE cart with controlled product", () =>
    addConfiguredProductToPeCart(page, config)
  );
  await test.step("Continue from cart to checkout", () => cart.proceedToCheckout());
  const guestLogin = new GuestLoginPage(page);
  await test.step("Open Samsung Account login from checkout", () =>
    guestLogin.openRegisteredLoginFromCheckout()
  );

  await test.step("Validate Samsung Account destination", async () => {
    expect(new URL(page.url()).hostname).toBe("account.samsung.com");
  });
  // Zephyr also permits guest checkout. Prove the landing in a fresh cart
  // without sharing cookies with the Samsung Account redirect above.
  await test.step("Continue as guest and verify the PE checkout contact form", async () => {
    const context = await browser.newContext({
      ...desktopViewport.desktopOptions({ width: 1440, height: 900 }),
      storageState: { cookies: [], origins: [] },
    });
    try {
      const guestPage = await context.newPage();
      const guestCart = await addConfiguredProductToPeCart(guestPage, config);
      await guestCart.validateProductInCart();
      await guestCart.proceedToCheckout();
      const guest = new GuestLoginPage(guestPage);
      await guest.validateCheckoutLoginPage();
      await guest.checkoutAsGuest(`pe-qst-${Date.now()}@mailinator.com`);
      await expect(guestPage).toHaveURL(url =>
        url.origin === config.baseUrl.origin && url.pathname === "/pe/checkout/one" &&
        url.searchParams.getAll("step").length === 1 &&
        url.searchParams.get("step") === "CHECKOUT_STEP_CONTACT_INFO"
      );
      const name = guestPage.locator("input[name=firstName]:visible");
      await expect(name).toBeEditable({ timeout: 60000 });
      await expect(guestPage.locator("input[name=lastName]:visible")).toBeEditable();
      await testInfo.attach("PE guest checkout contact form", {
        body: await guestPage.screenshot(), contentType: "image/png",
      });
      testInfo.annotations.push({ type: "checkout-entry", description: "Guest checkout reached. Registered login destination checked separately." });
    } finally {
      await context.close();
    }
  });
});

test("SAM-25088 @qst @pe @base-store @safe @guest @reuse - Save option not visible", async ({ page }, testInfo) => {
  test.setTimeout(240000);
  const config = requirePeProductConfig();
  recordOfficialEvidence(testInfo, "SAM-25088");

  await test.step("Reach guest delivery step", () => reachPeGuestDelivery(page, config));
  const saveAddress = page
    .getByRole("checkbox", { name: /Guardar datos de env[ií]o en Mi cuenta/i })
    .filter({ visible: true });
  await test.step("Validate Save address option is absent for guest", async () => {
    await expect(saveAddress).toHaveCount(0);
  });
});

test("SAM-25089 @qst @pe @base-store @safe @guest @reuse - Different billing and shipping", async ({ page }, testInfo) => {
  test.setTimeout(300000);
  const config = requirePeProductConfig();
  recordOfficialEvidence(testInfo, "SAM-25089");

  const { checkout } = await test.step("Reach guest delivery step", () =>
    reachPeGuestDelivery(page, config)
  );
  expect([testData.address.street,testData.address.number]).not.toEqual([testData.billingAddress.street,testData.billingAddress.number]);
  await test.step("Fill shipping address", () => checkout.fillAddress(testData.address));
  await test.step("Validate different billing address", () =>
    checkout.validateDifferentBillingAddress(testData.billingAddress)
  );

  await test.step('Preserve Shipping and complete the official transition to Payment',async()=>{
    await assertPeBilling(page,testData.billingAddress);
    await checkout.validateAddressValues(testData.address);
    await checkout.selectShippingMethod();
    await checkout.acceptTerms();
    await checkout.continueToPayment();
    await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  });

  testInfo.annotations.push({
    type: "qst-reuse-note",
    description: "Shipping and a distinct billing address are populated and validated in checkout and the official Payment page is reached without payment or order submission.",
  });
});

test("SAM-25090 @qst @pe @base-store @destructive @guest @reuse - Validate home delivery", async ({ page }, testInfo) => {
  test.setTimeout(300000);
  const config = requirePeProductConfig();
  recordOfficialEvidence(testInfo, "SAM-25090");
  if (config.environment === 'S2') {
    test.setTimeout(600000);
    const home = peConfigModule.getPeConfirmationConfig({ ...process.env, PE_QST_CONFIRMATION_METHOD:'card' });
    await test.step("Select home delivery, validate its terms and place one confirmed guest order", () =>
      verifyPeHomeOrder(page, home, testInfo));
    return;
  }

  const { checkout } = await test.step("Reach guest delivery step", () =>
    reachPeGuestDelivery(page, config)
  );
  await test.step("Fill delivery address", () => checkout.fillAddress(testData.address));
  const delivery = page.getByRole("tabpanel", { name: "Envío", exact: true })
    .filter({ visible: true })
    .getByRole("listitem").filter({ hasText: /Para envíos a provincias/i })
    .filter({ visible: true });
  await test.step("Select province home delivery", async () => {
    await expect(delivery, "The active shipping panel must finish replacing its delivery options before selection.")
      .toHaveCount(1, { timeout: 30000 });
    await expect(delivery).toBeVisible({ timeout: 30000 });
    await delivery.click();
  });
  const selectedDelivery = (await delivery.innerText()).match(/Env[ií]o\s+regular\s+(?:Gratis|S\/\.?\s*[\d,.]+)/i)?.[0];
  expect(selectedDelivery, "The selected delivery option must expose its delivery fee.").toBeTruthy();
  await test.step("Validate regular delivery in order summary", async () => {
    await expect(page.getByRole("heading", { name: "Resumen de la orden", exact: true })).toBeVisible();
    const summaryDelivery = page.getByRole("region").filter({ hasText: /Env[ií]o\s+regular/i }).first();
    await expect(summaryDelivery).toBeVisible({ timeout: 30000 });
    await expect(summaryDelivery).toContainText(selectedDelivery);
  });

  testInfo.annotations.push({
    type: "qst-reuse-note",
    description: "The PE province home-delivery option and its Order Summary selection are validated without continuing to payment. Calendar and order placement remain unproven.",
  });
});
