import PaymentPage from "./PaymentPage";
import paymentMarketProfile from "../utils/paymentMarketProfile";
import destructiveGuards from "../utils/destructiveGuards";

const { getPaymentMarketProfile } = paymentMarketProfile;
const { requirePaymentSubmitOptIn } = destructiveGuards;

export default class MarketPaymentPage extends PaymentPage {
  constructor(page, { market, cardPanel = "debit", requirePeNativeCard = false } = {}) {
    super(page);
    this.marketProfile = getPaymentMarketProfile(market);
    this.requirePeNativeCard = requirePeNativeCard;
    if (this.marketProfile.code === "MX") {
      if (!["credit", "debit"].includes(cardPanel)) throw new Error("MX cardPanel must be credit or debit.");
      const mxBaseCredit = cardPanel === "credit" && page.url().split("?")[0] === "https://stg2.shop.samsung.com/mx/checkout/one";
      this.mxBaseCredit = mxBaseCredit;
      this.creditCardOption = cardPanel === "credit"
        ? page.getByRole("button").filter({ has: page.getByRole("heading", { name: mxBaseCredit ? /^Tarjeta de Cr[eé]dito(?: through UPP)?$/i : /^Tarjeta de Cr[eé]dito$/i }) })
          .filter({ visible: true }).first()
        : page.getByRole("button", {
          name: /Tarjeta de (?:D[eé]bito\s*\/\s*Cr[eé]dito|Cr[eé]dito\s*\/\s*D[eé]bito)/i,
        }).filter({ visible: true }).first();
    }
    if (this.marketProfile.code === "CL") {
      // CL #23 returns decomposed acute accents in the native UPP label.
      if (page.url().split("?")[0] === "https://stg2.shop.samsung.com/cl/checkout/one") {
        this.clBaseS2 = true;
        this.creditCardOption = page.getByRole("button", {
          name: /^Tarjeta de Cr(?:é|e\u0301)dito\s*\/\s*D(?:é|e\u0301)bito\b/i,
        }).filter({ visible: true });
      }
      this.installmentsCombobox = page.getByRole("combobox", { name: /Intereses/i })
        .filter({ visible: true });
    }
  }

  async navigateBackToCart() {
    const { cartPath } = this.marketProfile;
    const editCartLink = this.page.locator(`a[href="${cartPath}"]`).first();

    await editCartLink.waitFor({ state: "visible", timeout: 30000 });
    await editCartLink.scrollIntoViewIfNeeded();

    await Promise.all([
      this.page.waitForURL((url) => url.pathname === cartPath, { timeout: 60000 }),
      editCartLink.click(),
    ]);
  }

  async selectInstallments() {
    if (this.marketProfile.code !== "CO") return super.selectInstallments();

    const installments = this.page
      .getByRole("combobox", { name: /Cuotas mensuales/i })
      .filter({ visible: true })
      .first();

    await installments.waitFor({ state: "visible", timeout: 30000 });

    const options = await installments.locator("option").evaluateAll((items) =>
      items
        .filter((option) => !option.disabled && option.value)
        .map((option) => option.value)
    );

    if (options.length) {
      await installments.selectOption(options[0]);
      return;
    }

    await installments.click();
    await this.page.keyboard.press("ArrowDown");
    await this.page.keyboard.press("Enter");
  }

  async placeOrderAndCapture(options = {}) {
    if (this.externalMercadoPago) return this.placeExternalMercadoPagoOrder(options);
    const { orderCodePattern } = this.marketProfile;
    const clCapture = this.marketProfile.code === "CL" ? {
      submitResponsePathPattern: this.clUppCredit
        ? /^\/tokocommercewebservices\/v2\/cl\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/cl-UPPMercadoCC\/submitOrder$/i
        : /^\/tokocommercewebservices\/v2\/cl\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/cl-mercadoCC\/submitOrder$/i,
      orderResponsePathPattern: /^\/tokocommercewebservices\/v2\/cl\/users\/[^/]+\/orders(?:\/|$)/i,
    } : {};
    const url = this.marketProfile.code === "MX" ? new URL(this.page.url()) : null;
    const mxCapture = this.marketProfile.code === "MX" &&
      url.origin === "https://stg2.shop.samsung.com" && url.pathname === "/mx/checkout/one" ? {
        // Card details can reference saved-card orders. Only the actual order
        // detail response may establish the identity of this submission.
        orderResponsePathPattern: /^\/tokocommercewebservices\/v2\/mx\/users\/[^/]+\/orders\/[^/]+$/i,
        submitResponsePathPattern: /^\/tokocommercewebservices\/v2\/mx\/users\/[^/]+\/carts\/[^/]+\/paymentmodes\/mx-(?:mercadoCC|UPPMercadoCC)(?:-noMSI)?\/submitOrder$/i,
      } : {};
    return super.placeOrderAndCapture({
      ...clCapture,
      ...mxCapture,
      ...options,
      orderCodePattern: options.orderCodePattern || orderCodePattern,
    });
  }

  async validateMxOrderConfirmation(orderCode, { timeout = 60000 } = {}) {
    const initial = new URL(this.page.url());
    if (this.marketProfile.code !== "MX" || initial.origin !== "https://stg2.shop.samsung.com" ||
        !/^\/mx\/(?:checkout\/one|orderConfirmation(?:;.*)?)$/i.test(initial.pathname)) {
      throw new Error("MX confirmation validation requires the S2 Base Store checkout or receipt.");
    }
    if (!/^MX\d{6}-\d{8}(?:_\d+)?$/i.test(orderCode || "")) {
      throw new Error("MX confirmation requires the order captured in this execution.");
    }
    const publicCode = orderCode.split("_")[0];
    await this.page.waitForURL((url) => {
      if (url.origin !== initial.origin || !/^\/mx\/orderConfirmation(?:;.*)?$/i.test(url.pathname)) return false;
      const actual = url.searchParams.get("orderCode") ||
        decodeURIComponent(url.pathname).match(/;orderCode=([^;&]+)/i)?.[1];
      return actual === orderCode || actual === publicCode ||
        (!orderCode.includes("_") && actual?.split("_")[0] === publicCode);
    }, { timeout }).catch(() => {
      throw new Error("MX did not reach the captured order's confirmation page; reconcile before another submit.");
    });
    await this.page.getByText(publicCode, { exact: false }).filter({ visible: true }).first()
      .waitFor({ state: "visible", timeout });
    await this.page.getByText(/Recibimos tu (?:orden|pedido).*exitos[ao]|Gracias por tu compra|Tu (?:pedido|orden) se encuentra en validaci[oó]n/i)
      .filter({ visible: true }).first().waitFor({ state: "visible", timeout });
    const final = new URL(this.page.url());
    return { confirmationValidated: true, finalUrl: final.origin + final.pathname };
  }

  async selectCreditCard() {
    if (this.requirePeNativeCard) {
      if (this.marketProfile.code !== "PE" || this.page.url().split("?")[0] !== "https://stg2.shop.samsung.com/pe/checkout/one") {
        throw new Error("PE_NATIVE_CARD_REQUIRES_S2_BASE_CHECKOUT");
      }
      // PE #24 re-rendered the accordion after payment readiness. Wait for the
      // native panel again instead of switching this card flow to a wallet.
      const heading = this.page.getByRole("heading", { name: /^Tarjeta de Crédito \/ Débito(?: through UPP)?$/i });
      const panel = this.page.getByRole("button").filter({ has: heading, visible: true });
      await panel.waitFor({ state: "visible", timeout: 90000 });
      const mode = await panel.evaluate(button => {
        const images = button.querySelectorAll("img.payment-image");
        const expected = /through\s+UPP/i.test(button.querySelector("h2")?.textContent) ? "pe-UPPMercadoCC" : "pe-mercadoCC";
        return images.length === 1 && images[0].classList.contains(expected) ? expected : null;
      });
      if (!mode) throw new Error("PE_NATIVE_CREDIT_MODE_UNPROVEN");
      this.creditCardOption = panel.filter({ has: this.page.locator(`img.payment-image.${mode}`) });
      // A Rewards split leaves other card forms mounted with the same IDs.
      // Resolve each field relative to the hosted number frame, including after a re-render.
      const numberFrame = this.page.locator('iframe[name="cardNumber"]:visible');
      this.cardHolderInput = numberFrame
        .locator('xpath=ancestor::*[.//input[@id="input-checkout__cardholderName"]][1]')
        .locator('input[id="input-checkout__cardholderName"]:visible');
      const installmentRegion = numberFrame.locator('xpath=ancestor::*[.//select or .//*[@role="combobox"]][1]');
      this.installmentsCombobox = this.installmentsCombobox.and(installmentRegion.locator('*'));
      await super.selectCreditCard();
      this.selectedPeCreditMode = mode;
      return;
    }
    const directCard = this.creditCardOption.filter({ visible: true }).first();

    if (["CL", "MX"].includes(this.marketProfile.code)) {
      // Native card accordions render asynchronously. Never route them through
      // a digital-wallet redirect while payment methods are loading.
      await directCard.waitFor({ state: "visible", timeout: 90000 });
      if (this.clBaseS2) {
        const label = (await this.creditCardOption.innerText()).normalize('NFC');
        if (/through UPP/i.test(label)) {
          const upp = this.creditCardOption.locator('img.payment-image.cl-UPPMercadoCC');
          if (await upp.count() !== 1) throw new Error("CL_UPP_CREDIT_MODE_UNPROVEN");
          this.clUppCredit = true;
        }
      }
      if (this.mxBaseCredit) {
        const heading = await directCard.getByRole("heading", { name: /^Tarjeta de Cr[eé]dito(?: through UPP)?$/i }).innerText();
        const modes = await directCard.locator('img.payment-image').evaluateAll(images =>
          images.flatMap(image => [...image.classList].filter(name => /^mx-(?:UPP)?mercadoCC(?:-noMSI)?$/i.test(name))));
        if (/through UPP/i.test(heading) && (modes.length !== 1 || !/^mx-UPPMercadoCC(?:-noMSI)?$/i.test(modes[0]))) {
          throw new Error("MX_UPP_CREDIT_MODE_UNPROVEN");
        }
        this.selectedMxCreditMode = modes[0] || "mx-mercadoCC";
      }
      return super.selectCreditCard();
    }

    if (this.marketProfile.code === "CO") {
      await directCard.waitFor({ state: "visible", timeout: 90000 }).catch(() => {
        throw new Error(
          "CO credit/debit card option did not render on Payment. Keep the SAM-24912 cart at one low-value product and verify the storefront payment methods before retrying."
        );
      });
      return super.selectCreditCard();
    }

    if (await directCard.isVisible().catch(() => false)) return super.selectCreditCard();

    const walletsHeading = this.page.getByRole("heading", { name: /^Billeteras digitales$/i }).filter({ visible: true }).first();
    const walletsMode = this.page.getByRole("button").filter({ has: walletsHeading }).first();
    await walletsMode.waitFor({ state: "visible", timeout: 90000 });
    if ((await walletsMode.getAttribute("aria-expanded")) !== "true") {
      await walletsMode.click();
      await this.page.waitForFunction(
        (element) => element.getAttribute("aria-expanded") === "true",
        await walletsMode.elementHandle(),
        { timeout: 30000 }
      );
    }

    const mercadoPagoHeading = this.page
      .getByRole("heading", {
        name: /^Mercado Pago \(Cr[eé]dito, D[eé]bito y Dinero en Cuenta\)$/i,
        exact: true,
      })
      .filter({ visible: true })
      .first();
    const mercadoPagoMode = this.page.getByRole("button").filter({ has: mercadoPagoHeading }).first();
    await mercadoPagoMode.waitFor({ state: "visible", timeout: 90000 });
    if ((await mercadoPagoMode.getAttribute("aria-expanded")) !== "true") {
      await mercadoPagoMode.click();
      await this.page.waitForFunction(
        (element) => element.getAttribute("aria-expanded") === "true",
        await mercadoPagoMode.elementHandle(),
        { timeout: 30000 }
      );
    }
    const redirect = this.page.getByRole("button", { name: /Ir a Mercado Pago/i }).filter({ visible: true }).first();
    await redirect.waitFor({ state: "visible", timeout: 60000 });
    await Promise.all([
      this.page.waitForURL((url) => /mercadopago\.com\.mx$/i.test(url.hostname), { timeout: 120000 }),
      redirect.click(),
    ]);

    const guestCardOption = this.page
      .getByRole("button", { name: /Tarjeta\s+Cr[eé]dito, d[eé]bito o prepaga/i })
      .filter({ visible: true })
      .first();
    const cardNumber = this.page.getByRole("textbox", { name: /N[uú]mero de tarjeta/i }).first();
    await Promise.race([
      guestCardOption.waitFor({ state: "visible", timeout: 90000 }),
      cardNumber.waitFor({ state: "visible", timeout: 90000 }),
    ]);
    if (await guestCardOption.isVisible().catch(() => false)) {
      await guestCardOption.click();
    }
    await this.page.getByText(/Completa los datos de tu tarjeta/i).waitFor({ state: "visible", timeout: 90000 });
    await this.externalCardField(/N[uú]mero de tarjeta/i);
    this.externalMercadoPago = true;
  }

  async fillCardData(card) {
    if (!this.externalMercadoPago) return super.fillCardData(card);
    if (process.env.SAM_PAUSE_BEFORE_PAYMENT) await require('../utils/samRunnerPause.cjs').beforePayment(this.page);
    const number = await this.externalCardField(/N[uú]mero de tarjeta/i);
    const holder = await this.externalCardField(/Nombre del titular/i);
    const expiry = await this.externalCardField(/Vencimiento/i);
    const cvv = await this.externalCardField(/C[oó]digo de seguridad/i);
    for (const [field, value] of [[number, card.number], [expiry, card.expiry], [cvv, card.cvv]]) {
      await field.fill("");
      await field.pressSequentially(value, { delay: 50 });
    }
    await holder.fill(card.holderName);
    await holder.click();
    // Mercado Pago can transiently render the CVV field as invalid even while
    // the Continue action is enabled and the next controlled click resolves
    // the gateway validation. Do not fail before the actionable state is checked.
  }

  async externalCardField(name) {
    const deadline = Date.now() + 90000;
    do {
      for (const frame of this.page.frames()) {
        const field = frame.getByRole("textbox", { name }).first();
        if (await field.isVisible().catch(() => false)) return field;
      }
      await this.page.waitForTimeout(250);
    } while (Date.now() < deadline);
    throw new Error(`Mercado Pago card field was not visible: ${name}`);
  }

  async validateCreditCardReady(card) {
    if (!this.externalMercadoPago) return super.validateCreditCardReady(card);
    const digits = (value) => value.replace(/\D/g, "");
    const fields = {
      number: await this.externalCardField(/N[uú]mero de tarjeta/i),
      holder: await this.externalCardField(/Nombre del titular/i),
      expiry: await this.externalCardField(/Vencimiento/i),
      cvv: await this.externalCardField(/C[oó]digo de seguridad/i),
    };
    if (digits(await fields.number.inputValue()) !== digits(card.number)) throw new Error("Mercado Pago external form did not retain the card number.");
    if ((await fields.holder.inputValue()).trim() !== card.holderName) throw new Error("Mercado Pago external form did not retain the holder name.");
    if (digits(await fields.expiry.inputValue()) !== digits(card.expiry)) throw new Error("Mercado Pago external form did not retain the expiry.");

    // CVV is a secure gateway field. Its aria-invalid state can be transient:
    // S2 has been observed showing a red validation message while Continue is
    // still enabled, and the controlled Continue retry below advances normally.
    // Treat the enabled action as the readiness gate; the payment flow itself
    // remains responsible for proving that the review step is actually reached.
    await fields.cvv.blur();
    await this.page.waitForTimeout(500);

    const continueButton = this.page.getByRole("button", { name: /^Continuar$/i }).filter({ visible: true }).last();
    await continueButton.waitFor({ state: "visible", timeout: 30000 });
    if (!(await continueButton.isEnabled())) {
      if ((await fields.cvv.getAttribute("aria-invalid")) === "true") {
        throw new Error("Mercado Pago rejected the configured security code and Continue remained disabled.");
      }
      throw new Error("Mercado Pago Continue remained disabled after configured test-card data.");
    }
  }

  async placeExternalMercadoPagoOrder({ orderCodePattern = this.marketProfile.orderCodePattern } = {}) {
    requirePaymentSubmitOptIn();

    const continueButton = this.page
      .getByRole("button", { name: /^Continuar$/i })
      .filter({ visible: true })
      .last();

    await continueButton.waitFor({ state: "visible", timeout: 30000 });
    await continueButton.scrollIntoViewIfNeeded();

    if (!(await continueButton.isEnabled())) {
      throw new Error("Mercado Pago Continue is visible but disabled after card data was filled.");
    }

    const cvvField = await this.externalCardField(/C[oó]digo de seguridad/i);
    await cvvField.blur();
    await this.page.waitForTimeout(500);

    await continueButton.waitFor({ state: "visible", timeout: 30000 });

    if (!(await continueButton.isEnabled())) {
      throw new Error("Mercado Pago Continue is disabled after card validation.");
    }

    const reviewReached = async (timeout = 15000) => {
      try {
        await Promise.race([
          this.page.waitForURL(
            (url) => /\/review\//i.test(url.pathname),
            { timeout }
          ),
          this.page
            .getByText(/Revisa tu pago/i)
            .waitFor({ state: "visible", timeout }),
        ]);
        return true;
      } catch {
        return false;
      }
    };

    await continueButton.click({ timeout: 30000 });

    let advancedToReview = await reviewReached(8000);

    if (!advancedToReview) {
      const secondContinue = this.page
        .getByRole("button", { name: /^Continuar$/i })
        .filter({ visible: true })
        .last();

      await secondContinue.waitFor({ state: "visible", timeout: 15000 });

      if (!(await secondContinue.isEnabled())) {
        throw new Error("Mercado Pago Continue became disabled before the second controlled click.");
      }

      await secondContinue.click({ timeout: 30000 });
      advancedToReview = await reviewReached(15000);
    }

    if (!advancedToReview) {
      const fallbackButton = this.page
        .locator("button")
        .filter({ hasText: /^Continuar$/i })
        .filter({ visible: true })
        .last();

      await fallbackButton.evaluate((button) => button.click());
      advancedToReview = await reviewReached(30000);
    }

    if (!advancedToReview) {
      throw new Error(
        `Mercado Pago Continue was clicked twice but the review step did not open. Current URL: ${this.page.url()}`
      );
    }

    await this.page
      .getByText(/Revisa tu pago/i)
      .waitFor({ state: "visible", timeout: 30000 });

    const payButton = this.page
      .getByRole("button", { name: /^Pagar$/i })
      .filter({ visible: true })
      .last();

    await payButton.waitFor({ state: "visible", timeout: 90000 });
    await payButton.scrollIntoViewIfNeeded();

    if (!(await payButton.isEnabled())) {
      throw new Error("Mercado Pago Pay button is visible but disabled on the review step.");
    }

    await payButton.click({ timeout: 30000 });

    await this.page.waitForURL(
      (url) => url.hostname === "stg2.shop.samsung.com" && /\/mx\/orderConfirmation/i.test(url.pathname),
      { timeout: 180000 }
    );
    const outcome = "CONFIRMATION";

    await this.page.waitForFunction(
      ({ source, flags }) => new RegExp(source, flags).test(document.body.innerText),
      { source: orderCodePattern.source, flags: orderCodePattern.flags },
      { timeout: 60000 }
    ).catch(() => null);

    const body = await this.page
      .locator("body")
      .innerText({ timeout: 30000 })
      .catch(() => "");

    const confirmationUrl = decodeURIComponent(this.page.url());
    const orderCode = confirmationUrl.match(/MX\d{6}-\d{8}(?:_\d+)?/i)?.[0] ||
      body.match(/MX\d{6}-\d{8}(?:_\d+)?/i)?.[0] ||
      body.match(orderCodePattern)?.[0] || null;

    if (!orderCode) {
      throw new Error(
        `MX S2 Mercado Pago reached the Samsung confirmation flow (${outcome}), but the order code was not rendered within 60s; do not retry blindly. Final URL: ${this.page.url()}`
      );
    }

    return {
      outcome,
      orderCode,
      finalUrl: new URL(this.page.url()).origin + new URL(this.page.url()).pathname,
      responses: [],
    };
  }
}
