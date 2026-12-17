import BasePage from "./BasePage";

export default class GuestOrderTrackingPage extends BasePage {
  constructor(page, options = {}) {
    super(page);

    this.market = String(options.market || "pe").toLowerCase();
    this.environment = options.environment;
    const mode = options.verificationMode || "otp";
    if (!["otp", "order-email"].includes(mode) ||
        (mode === "order-email" && (this.market !== "co" || options.environment !== "S1"))) {
      throw new Error("Direct order/email tracking is supported only for the verified CO S1 UI.");
    }
    this.directOrderLookup = mode === "order-email";
    this.currencyPattern = options.currencyPattern || /S\/\s*[\d,.]+/;
    this.productPattern = options.productPattern || /RB45DG6300B1PE|Refrigeradora|producto/i;

    this.form = this.directOrderLookup ? page.getByRole("main").locator("form").filter({
      has: page.getByRole("button", { name: "Buscar", exact: true }),
    }) : page.locator("form").filter({
      has: page.getByRole("button", { name: /Enviar código|Reenviar Código/i }),
    });
    this.orderNumber = this.form.locator('input[type="text"]').first();
    this.email = this.form.locator('input[type="email"]');
    this.verificationCode = this.form.getByRole("textbox", {
      name: this.market === "co" ? /C[oó]digo OTP/i : /Código de Verificación/i,
    });
    this.sendCodeButton = this.form.getByRole("button", {
      name: this.market === "co" ? /Enviar c[oó]digo/i : "Enviar código",
      exact: this.market !== "co",
    });
    this.searchButton = this.form.getByRole("button", {
      name: "Buscar",
      exact: true,
    });
  }

  isOtpEndpoint(response) {
    const pathname = new URL(response.url()).pathname;
    return response.request().method() === "POST" &&
      new RegExp(`/tokocommercewebservices/v2/${this.market}/guest/sendOrderOtp$`, "i").test(pathname);
  }

  async validateGuestTrackingForm() {
    if (this.directOrderLookup) this.validateDirectLookupOrigin();
    let formReady = false;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      formReady = await this.form.waitFor({ state: "visible", timeout: 30000 })
        .then(() => true)
        .catch(() => false);
      if (formReady) break;
      if (attempt === 1) {
        await this.page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
      }
    }
    if (!formReady) {
      throw new Error("Guest Track Order form did not render after one controlled reload.");
    }

    const fields = this.directOrderLookup ? [this.orderNumber, this.email] : [this.orderNumber, this.email, this.verificationCode];
    for (const field of fields) {
      await field.waitFor({ state: "visible" });
    }

    if ((await this.orderNumber.getAttribute("required")) === null) {
      throw new Error("Guest order number is not marked as required.");
    }
    if ((await this.email.getAttribute("required")) === null) {
      throw new Error("Guest order email is not marked as required.");
    }
    if ((await this.email.getAttribute("type")) !== "email") {
      throw new Error("Guest order email does not use native email validation.");
    }
    if (this.directOrderLookup && (await this.sendCodeButton.count() || await this.verificationCode.count())) {
      throw new Error("CO S1 direct tracking unexpectedly requires OTP; update the flow instead of bypassing verification.");
    }
    if (!(await this.searchButton.isDisabled())) {
      throw new Error("Guest order Search should be disabled before verification.");
    }
  }

  async validateRequiredAndEmailMessages() {
    await this.orderNumber.focus();
    await this.orderNumber.blur();
    await this.email.focus();
    await this.email.blur();

    await this.form
      .getByText("Por favor, ingrese un número de pedido válido", {
        exact: true,
      })
      .waitFor({ state: "visible" });
    await this.form
      .getByText("Por favor, ingrese el correo asociado al pedido", {
        exact: true,
      })
      .waitFor({ state: "visible" });

    await this.orderNumber.fill("INVALID-ORDER-FORMAT");
    await this.email.fill("invalid-email");
    await this.email.blur();
    await this.form
      .getByText("Por favor, ingrese el correo asociado al pedido", {
        exact: true,
      })
      .waitFor({ state: "visible" });
  }

  async validateInvalidVerificationRequest() {
    // Deliberately nonexistent data: validates the guest API contract without
    // coupling the form check to an existing order or sending mail to a real address.
    await this.orderNumber.fill("QA-NOT-A-REAL-ORDER");
    await this.email.fill("qa.invalid@example.invalid");

    const responsePromise = this.page.waitForResponse(
      (response) => this.isOtpEndpoint(response),
      { timeout: 30000 }
    );
    await this.sendCodeButton.click();
    const response = await responsePromise;

    if (response.status() !== 401) {
      throw new Error(
        `Invalid guest order OTP request returned HTTP ${response.status()}, expected 401.`
      );
    }
    if (!(await this.searchButton.isDisabled())) {
      throw new Error("Search became enabled without a valid verification code.");
    }

    return {
      method: response.request().method(),
      status: response.status(),
      endpoint: new URL(response.url()).origin + new URL(response.url()).pathname,
    };
  }

  async requestVerificationCode(orderNumber, email, { maxAttempts = 1, retryDelayMs = 15000 } = {}) {
    if (this.directOrderLookup) throw new Error("CO S1 uses its order/email lookup, not the OTP request flow.");
    if (!orderNumber || !email) {
      throw new Error(
        "Guest order number and email must be supplied at runtime."
      );
    }

    await this.orderNumber.fill(orderNumber);
    await this.email.fill(email);

    let response;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const responsePromise = this.page.waitForResponse(
        (candidate) => this.isOtpEndpoint(candidate),
        { timeout: 30000 }
      );
      await this.sendCodeButton.click();
      response = await responsePromise;

      console.log("[mx-tracking-otp]", JSON.stringify({
        attempt,
        status: response.status(),
        endpoint: new URL(response.url()).origin + new URL(response.url()).pathname,
      }));

      if (response.ok()) break;
      if (response.status() !== 401 || attempt === maxAttempts) {
        throw new Error(
          `Guest order OTP request was rejected with HTTP ${response.status()} after ${attempt} attempt(s).`
        );
      }
      // A newly confirmed order can need a short backend indexing window
      // before guest tracking accepts the causal order/email pair.
      await this.page.waitForTimeout(retryDelayMs);
    }

    // MX currently confirms an accepted OTP request by switching the form to
    // its active verification state (code input + resend countdown). The old
    // transient toast is not consistently rendered.
    await this.verificationCode.waitFor({ state: "visible", timeout: 30000 });
    if (this.market !== "co") {
      const resendButton = this.form.getByRole("button", { name: /Reenviar c[oó]digo/i });
      await resendButton.waitFor({ state: "visible", timeout: 30000 });
      if (!(await resendButton.isDisabled())) {
        throw new Error("OTP request returned success but the resend countdown was not active.");
      }
    }

    return {
      method: response.request().method(),
      status: response.status(),
      accepted: response.ok(),
      endpoint: new URL(response.url()).origin + new URL(response.url()).pathname,
    };
  }

  async submitVerificationCode(otp, orderNumber) {
    if (this.directOrderLookup) throw new Error("CO S1 direct lookup must not submit an OTP.");
    if (!/^\d{6}$/.test(otp)) {
      throw new Error("Guest tracking OTP must contain exactly six digits.");
    }

    await this.verificationCode.fill(otp);
    await this.searchButton.waitFor({ state: "visible", timeout: 30000 });
    if (!(await this.searchButton.isEnabled())) {
      throw new Error("Guest order Search remained disabled after the OTP was filled.");
    }

    const coS2 = this.market === "co" && this.environment === "S2" &&
      /^https:\/\/stg2\.shop\.samsung\.com\/co\/mypage\/orders\/?(?:[?#]|$)/.test(this.page.url());
    if (coS2) {
      // A connection closed before a response must not be treated as an
      // incorrect code, an absent order or a reason to submit a new order.
      const matches = request => request.method() === "POST" && request.url().split("?")[0] ===
        "https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/guest/trackOrderAuthenticate";
      const requests = new Set();
      const capture = request => { if (matches(request)) requests.add(request); };
      let closed = false;
      const failed = request => {
        if (requests.has(request) && request.failure()?.errorText === "net::ERR_CONNECTION_CLOSED") closed = true;
      };
      this.page.on("request", capture);
      this.page.on("requestfailed", failed);
      try {
        await this.searchButton.click();
        try {
          await this.waitForTrackedOrder(orderNumber);
        } catch (error) {
          if (error.name !== "TimeoutError" || !closed || requests.size !== 1) throw error;
          const lost = new Error("CO S2 tracking connection closed before the order view loaded.");
          lost.code = "CO_TRACKING_CONNECTION_CLOSED";
          throw lost;
        }
      } finally {
        this.page.off("request", capture);
        this.page.off("requestfailed", failed);
      }
      return;
    }
    await this.searchButton.click();
    await this.waitForTrackedOrder(orderNumber);
  }

  async waitForTrackedOrder(orderNumber) {
    const trackedOrder = this.page.getByRole("main").getByText(orderNumber, { exact: false }).first();
    const notFound = this.page.getByText(/No hemos podido encontrar ning[uú]n pedido/i).first();
    const outcome = await Promise.race([
      trackedOrder.waitFor({ state: "visible", timeout: 60000 }).then(() => "order"),
      notFound.waitFor({ state: "visible", timeout: 60000 }).then(() => "not-found"),
    ]);
    if (outcome === "not-found") {
      throw new Error(
        `Guest Track Order accepted the OTP but could not find ${orderNumber} in the current BaseSite.`
      );
    }
  }

  validateDirectLookupOrigin() {
    const url = new URL(this.page.url());
    if (url.origin !== "https://stg.shop.samsung.com" || !/^\/co\/mypage\/orders\/?$/.test(url.pathname)) {
      throw new Error("Direct order/email tracking must stay on the verified CO S1 orders page.");
    }
  }

  async lookupOrderByEmail(orderNumber, email) {
    if (!this.directOrderLookup) throw new Error("This tracking UI requires OTP verification.");
    this.validateDirectLookupOrigin();
    await this.orderNumber.fill(orderNumber);
    await this.email.fill(email);
    await this.email.blur();
    await this.searchButton.click();
    await this.page.getByRole("main").getByText(orderNumber, { exact: false }).first()
      .waitFor({ state: "visible", timeout: 60000 });
  }

  async validateTrackedOrder(orderNumber) {
    const main = this.page.getByRole("main");
    const order = main.getByText(orderNumber, { exact: false }).first();
    await order.waitFor({ state: "visible", timeout: 60000 });

    const card = order.locator(
      "xpath=ancestor::*[.//button[normalize-space()='Ver detalles'] or .//a[normalize-space()='Ver detalles']][1]"
    );
    const details = card.getByRole("link", { name: /Ver detalles/i })
      .or(card.getByRole("button", { name: /Ver detalles/i })).first();
    await details.waitFor({ state: "visible", timeout: 30000 });

    const standardStatuses = /Pedido Registrado|Recibido|Pagado|En proceso|Procesando|Preparando env[i\u00ed]o|En camino|Entregado|Order received|Processing|Shipping/i;
    const statusPattern = this.market === "mx"
      ? new RegExp(`${standardStatuses.source}|Cancelado`, "i")
      : standardStatuses;
    const status = card.getByText(statusPattern).first();
    await status.waitFor({ state: "visible", timeout: 30000 });
    const statusText = (await status.innerText()).trim();

    await this.screenshot("guest-order-tracking-card");
    await details.click();
    await main.getByText(orderNumber, { exact: false }).last()
      .waitFor({ state: "visible", timeout: 60000 });

    const tracking = main.getByText(statusPattern).first();
    await tracking.waitFor({ state: "visible", timeout: 30000 });
    const detailText = await main.innerText();
    const hasOrderSummary = this.currencyPattern.test(detailText);
    const hasProduct = this.productPattern.test(detailText);
    await this.screenshot("guest-order-tracking-details");

    return {
      status: statusText,
      hasOrderSummary,
      hasProduct,
    };
  }
}
