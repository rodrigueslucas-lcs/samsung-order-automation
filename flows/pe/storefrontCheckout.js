import ProductPage from "../../pages/ProductPage";
import CartPage from "../../pages/CartPage";
import GuestLoginPage from "../../pages/GuestLoginPage";
import CheckoutPage from "../../pages/CheckoutPage";
import PaymentPage from "../../pages/PaymentPage";
import MarketPaymentPage from "../../pages/MarketPaymentPage";
import { testData } from "../../utils/testData";
import peBusinessEvidence from "../../utils/peBusinessEvidence.cjs";
import productCartReadback from "../../utils/productCartReadback.cjs";
import peBogoEvidence from "./bogoEvidence.cjs";
import { test, expect } from "@playwright/test";

const { captureBusinessExchange, attachProductContext } = peBusinessEvidence;

async function bootstrapPeStorefront(page, config) {
  if (!config.setupUrl) return;
  await test.step(`Bootstrap PE ${config.environment || "staging"} storefront session`, async () => {
    const current = new URL(page.url());
    if (current.hostname === config.baseUrl.hostname && current.pathname.startsWith("/pe")) return;
    await page.goto(config.setupUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.getByText(/you can access pages now/i).waitFor({ state: "visible", timeout: 20000 });
  });
}

export async function addConfiguredProductToPeCart(page, config, { addButtonName, observeDesktop } = {}) {
  await bootstrapPeStorefront(page, config);
  const testInfo = test.info();
  await attachProductContext(testInfo, config);
  const product = new ProductPage(page, {
    setupUrl: config.setupUrl?.href || null,
    sku: config.sku,
    pdpUrl: config.pdpUrl.href,
    cartUrl: config.cartUrl.href,
    cartReadback: (target, options) => productCartReadback.readProductCartSku(target, { ...options, market: 'PE' }),
  });
  await test.step("Open controlled PE PDP and add configured product to cart", async () => {
    await captureBusinessExchange(page, testInfo, "Add to Cart", () =>
      product.addConfiguredPdpToCart({ waitForCartMutation: true, ...(addButtonName ? { addButtonName } : {}),
        ...(observeDesktop ? { configureProduct: async () => {
          await expect(page.getByRole('main').getByText(config.sku,{exact:true}).filter({visible:true}).first()).toBeVisible({timeout:60000});
          await expect(page.getByRole('main').locator('img:visible').first()).toBeVisible({timeout:60000});
          await observeDesktop('pdp');
        }} : {}) })
    );
  });

  return new CartPage(page, {
    cartUrl: config.cartUrl.href,
    sku: config.sku,
    productNamePattern: null,
    currencyPattern: /S\/\s*[\d,.]+/,
  });
}

export async function reachPeGuestDelivery(page, config, options = {}) {
  const testInfo = test.info();
  const cart = await addConfiguredProductToPeCart(page, config, { observeDesktop:options.observeDesktop });
  if (options.observeDesktop) {
    const skus = page.getByRole('main').getByText(config.sku, { exact: true }).filter({ visible: true });
    await expect(skus.first()).toBeVisible({ timeout: 30000 });
    if (await skus.count() > 1) {
      // The promotion can repeat the paid SKU. Reconcile every visible copy
      // against the native persisted cart before continuing to guest checkout.
      const [response] = await Promise.all([
        page.waitForResponse(response => {
          const url = new URL(response.url());
          return response.request().method() === 'GET' &&
            url.origin === 'https://' + config.environment.toLowerCase() + '-smb-api-cdn.ecom-stg.samsung.com' &&
            url.pathname === '/tokocommercewebservices/v2/pe/users/current/carts/current';
        }, { timeout: 60000 }),
        page.reload({ waitUntil: 'domcontentloaded' }),
      ]);
      expect(response.status()).toBe(200);
      const proof = peBogoEvidence.validatePeBogoCart(await response.json(), config.sku);
      const sameSkuGifts = proof.gifts.filter(gift => gift.sku === config.sku);
      expect(sameSkuGifts.length).toBeGreaterThan(0);
      await expect(skus).toHaveCount(1 + sameSkuGifts.length, { timeout: 30000 });
      await testInfo.attach('PE visual cart paid and gift copies', { body: JSON.stringify(proof), contentType: 'application/json' });
    } else {
      await cart.validateProductInCart();
    }
    await options.observeDesktop('cart');
  }
  await options.observeStage?.('cart', page);
  if (options.requireQuantityOne) {
    await test.step("Verify controlled PE order cart contains quantity one", () => cart.validateQuantityLowerBoundary());
  }
  await test.step("Continue from cart to guest checkout", async () => {
    await captureBusinessExchange(page, testInfo, "Checkout Entry", () => cart.proceedToCheckout());
  });

  const guest = new GuestLoginPage(page);
  const guestEmail = options.trackingInbox
    ? options.trackingInbox + '@mailinator.com' : `pe-qst-${Date.now()}@mailinator.com`;
  if (options.observeDesktop) {
    await expect(page.locator('input[type=email]:visible').first()).toBeVisible({timeout:30000});
    await options.observeDesktop('guest');
  }
  await test.step("Continue as guest with isolated QST email", async () => {
    if (options.trackingInbox) {
      if (!/^SAM-2510[02] /.test(testInfo.title) || config.environment !== 'S2' ||
          !/^pe-[a-f0-9]{20}$/.test(options.trackingInbox)) throw Error('PE_TRACK_INBOX_SCOPE');
      await guest.checkoutAsGuest(guestEmail);
    } else {
      await captureBusinessExchange(page, testInfo, "Guest Checkout Session", () =>
        guest.checkoutAsGuest(guestEmail)
      );
    }
  });

  const checkout = new CheckoutPage(page);
  if (options.observeDesktop) {
    await expect(page.locator('input[name=firstName]:visible').first()).toBeVisible({timeout:30000});
    await options.observeDesktop('contact');
  }
  await test.step("Complete customer contact information", async () => {
    const customer = options.trackingInbox && testInfo.title.startsWith('SAM-25100 ')
      ? { firstName:'Prueba', lastName:'Automatizada', phone:'900000000', documentType:'DNI', documentNumber:'12345678' }
      : testData.customer;
    const contact = () => checkout.fillCustomerData(customer, { guestEmail });
    if (options.trackingInbox) await contact();
    else await captureBusinessExchange(page, testInfo, "Checkout Contact", contact);
  });
  await options.observeStage?.('checkout', page);
  return { cart, checkout };
}

export async function preparePeGuestDelivery(page, config, options = {}) {
  const testInfo = test.info();
  const { cart, checkout } = await reachPeGuestDelivery(page, config, options);
  // Keep the isolated tracking identity out of request/response attachments.
  const exchange = (name, action) => options.trackingInbox
    ? action() : captureBusinessExchange(page, testInfo, name, action);
  await test.step("Complete delivery address", async () => {
    await exchange("Delivery Address", () =>
      checkout.fillAddress(options.address || testData.address)
    );
  });
  await test.step("Select shipping method and accept terms", async () => {
    await exchange("Delivery Method", async () => {
      if (config.guestDeliveryModeCode) {
        const modes = page.locator('input[type="radio"][name$="delivery_mode_option"]');
        await modes.first().waitFor({ state: "attached", timeout: 60000 });
        const choice = modes.and(page.locator(`[id$="${config.guestDeliveryModeCode}"]`));
        await expect(choice, "Configured native delivery code must identify one eligible option").toHaveCount(1);
        await expect(choice).toBeEnabled();
        if (!await choice.isChecked()) await checkout.persistShippingSelection(choice.locator("xpath=ancestor::label[1]"));
        await expect(choice).toBeChecked();
      } else await checkout.selectShippingMethod();
      await checkout.acceptTerms();
      await options.verifyDelivery?.(page, checkout);
    });
  });
  return { cart, checkout, exchange };
}

export async function reachPeGuestPayment(page, config, options = {}) {
  const { cart, checkout, exchange } = await preparePeGuestDelivery(page, config, options);
  await test.step("Continue to payment", async () => {
    await options.observeDesktop?.('delivery');
    await exchange("Checkout to Payment", () => {
      return checkout.continueToPayment({ expectedPaymentMode: options.expectedPaymentMode });
    });
  });
  const payment = new MarketPaymentPage(page, { market: "PE" });
  await payment.validatePaymentPage({ expectedPaymentMode: options.expectedPaymentMode });
  await options.observeDesktop?.('payment');
  await options.observeStage?.('payment', page);
  return { cart, checkout, payment };
}

export async function reachPeRegisteredDelivery(page, config, options = {}) {
  const testInfo = test.info();
  let cart;
  if (options.verifyExistingCart) {
    await test.step("Cart · Verify the selected QA cart before checkout", options.verifyExistingCart);
    cart = new CartPage(page, { sku: config.sku, cartUrl: config.cartUrl.href });
    await expect(page.getByRole('main').getByText(config.sku, { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30000 });
  } else if (options.requireEmptyCart) {
    await test.step("Cart · Verify empty account cart without resetting it", options.requireEmptyCart);
  } else {
    const cleanCart = new CartPage(page, { cartUrl: config.cartUrl.href });
    await test.step("Cart · Reset authenticated cart", () => cleanCart.clearPeCartAndConfirmEmpty());
  }
  if (!cart) cart = await addConfiguredProductToPeCart(page, config);
  await options.observeStage?.("cart", page);
  await test.step("Checkout · Continue as registered customer", () =>
    captureBusinessExchange(page, testInfo, "Registered Checkout Entry", () =>
      cart.proceedToAuthenticatedCheckout()
    )
  );

  const checkout = new CheckoutPage(page);
  await test.step("Contact · Resolve registered checkout state", async () => {
    await page.waitForURL(/CHECKOUT_STEP_(CONTACT_INFO|DELIVERY)/, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });

    if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) {
      await captureBusinessExchange(page, testInfo, "Registered Checkout Contact", () =>
        checkout.fillCustomerData(testData.customer)
      );
      return;
    }

    await page
      .getByRole("heading", { name: /^2\.\s*Direcci[oó]n de entrega$/i, level: 2 })
      .waitFor({ state: "visible", timeout: 60000 });
  });
  await options.observeStage?.("checkout", page);
  return { cart, checkout };
}

export async function reachPeRegisteredPayment(page, config, options = {}) {
  const testInfo = test.info();
  const { cart, checkout } = await reachPeRegisteredDelivery(page, config, options);
  await test.step("Delivery · Select new address", async () => {
    await checkout.selectNewAuthenticatedAddress();
  });
  await test.step("Delivery · Fill shipping address", () =>
    captureBusinessExchange(page, testInfo, "Registered Delivery Address", () =>
      checkout.fillAddress(options.address || testData.address)
    )
  );

  await test.step("Delivery · Keep profile data unchanged", async () => {
    const saveAddress = page.getByRole("checkbox", {
      name: /Guardar datos de env[ií]o en Mi cuenta/i,
    });
    if (await saveAddress.isVisible().catch(() => false) && await saveAddress.isChecked()) {
      await saveAddress.uncheck();
    }
  });

  await test.step("Delivery · Select shipping method", () =>
    captureBusinessExchange(page, testInfo, "Registered Delivery Method", () => checkout.selectShippingMethod())
  );
  await test.step("Checkout · Accept terms", () => checkout.acceptTerms());
  await test.step("Payment · Continue to payment", () =>
    captureBusinessExchange(page, testInfo, "Registered Checkout to Payment", () =>
      checkout.continueToPayment({ expectedPaymentMode: options.expectedPaymentMode })
    )
  );
  const payment = new PaymentPage(page);
  await test.step("Payment · Validate payment page", () =>
    payment.validatePaymentPage({ expectedPaymentMode: options.expectedPaymentMode })
  );
  await options.observeStage?.("payment", page);
  return { cart, checkout, payment };
}
