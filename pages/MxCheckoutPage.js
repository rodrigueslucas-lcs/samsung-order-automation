import BasePage from "./BasePage";
import contactTransition from "../utils/mxContactTransition.cjs";
import readiness from "../utils/mxPaymentUiReadiness.cjs";

const { continueMxContactToDelivery, continueMxDeliveryToPayment } = contactTransition;

export default class MxCheckoutPage extends BasePage {
  constructor(page, { storefront = null } = {}) {
    super(page);
    this.storefront = storefront;
    this.contactContinue = page.getByRole("button", {
      name: /Continuar al m[eé]todo de entrega/i,
    });
  }

  async startGuest(email) {
    await this.page.getByPlaceholder(/ingresa tu correo/i).fill(email);
    const guest = this.page.getByRole("button", {
      name: /Continuar como (usuario )?invitado/i,
    });
    await guest.click();
    await this.page.waitForURL(/CHECKOUT_STEP_CONTACT_INFO/, { timeout: 60000 });
    // The guest email entered on the previous step is not always carried into
    // Contact Info. This field is required before Delivery can open.
    const contactEmail = this.page.getByRole("textbox", { name: "email", exact: true });
    await contactEmail.waitFor({ state: "visible", timeout: 30000 });
    await contactEmail.fill(email);
    if (await contactEmail.inputValue() !== email) {
      throw new Error("MX guest contact email was not retained.");
    }
  }

  async fillContact({ firstName, lastName, phone }) {
    await this.page.getByRole("textbox", { name: "firstName" }).fill(firstName);
    await this.page.getByRole("textbox", { name: "lastName" }).fill(lastName);
    await this.page.getByRole("textbox", { name: "phone", exact: true }).fill(phone);
    if ((await this.page.getByRole("textbox", { name: "phone", exact: true }).inputValue()) !== phone) {
      throw new Error("MX guest phone was not retained.");
    }

    const checkboxes = this.page.locator('input[type="checkbox"]:visible');
    for (let index = 0; index < await checkboxes.count(); index += 1) {
      const checkbox = checkboxes.nth(index);
      if (!(await checkbox.isChecked())) await checkbox.check({ force: true });
    }

    await this.contactContinue.waitFor({ state: "visible", timeout: 30000 });
    if (!(await this.contactContinue.isEnabled())) {
      throw new Error("MX Contact continue remained disabled after valid QA data.");
    }
    await this.contactContinue.click();
    await this.page.waitForURL(/CHECKOUT_STEP_DELIVERY/, { timeout: 60000 });
  }

  async fillRegisteredContact({ firstName, lastName, phone }) {
    const deliveryRegion = this.page.getByRole("region", {
      name: /2\. M[eé]todo de Entrega/i,
    });
    const firstNameInput = this.page
      .getByRole("textbox", { name: "firstName", exact: true })
      .filter({ visible: true });
    const deliveryOpened = await deliveryRegion
      .waitFor({ state: "visible", timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    if (deliveryOpened) return;

    await firstNameInput.waitFor({ state: "visible", timeout: 30000 });

    const lastNameInput = this.page
      .getByRole("textbox", { name: "lastName", exact: true })
      .filter({ visible: true });
    const phoneInput = this.page
      .getByRole("textbox", { name: "phone", exact: true })
      .filter({ visible: true });
    await firstNameInput.fill(firstName);
    await lastNameInput.fill(lastName);
    await phoneInput.fill(phone);

    for (const name of [/T[eé]rminos y condiciones/i, /Aviso de Privacidad/i]) {
      const checkbox = this.page.getByRole("checkbox", { name }).first();
      await checkbox.waitFor({ state: "visible", timeout: 30000 });
      if (!(await checkbox.isChecked())) await checkbox.check({ force: true });
    }

    const optionalAccountChoices = this.page.getByRole("checkbox", {
      name: /ofertas y promociones|Samsung Rewards/i,
    });
    for (let index = 0; index < await optionalAccountChoices.count(); index += 1) {
      const checkbox = optionalAccountChoices.nth(index);
      if (await checkbox.isChecked()) await checkbox.uncheck({ force: true });
    }

    await this.contactContinue.waitFor({ state: "visible", timeout: 30000 });
    if (!(await this.contactContinue.isEnabled())) {
      throw new Error("MX registered Contact continue remained disabled after required QA data.");
    }
    await continueMxContactToDelivery(this.page, this.contactContinue, { storefront: this.storefront });
  }

  async waitForRegisteredAddressModes() {
    const delivery = this.page.getByRole("region", { name: /^2\. M[eé]todo de Entrega$/i });
    const modes = delivery.getByRole("radio", {
      name: /^(Direcci[oó]n guardada|Nueva direcci[oó]n|Saved address|New address)$/i,
    }).filter({ visible: true });
    const rendered = await modes.first().waitFor({ state: "visible", timeout: 20000 })
      .then(() => true, () => false);
    if (!rendered) {
      if (!/CHECKOUT_STEP_DELIVERY/.test(this.page.url())) {
        throw new Error("MX saved-address checkout left Delivery before the address modes rendered.");
      }
      // The delivery region can open while its dynamic form remains a skeleton.
      // Reload once before concluding anything about saved-address availability.
      await this.page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
      await modes.first().waitFor({ state: "visible", timeout: 60000 }).catch(() => {
        throw new Error("MX Delivery address modes remained unrendered after one reload; saved-address availability could not be determined.");
      });
    }
    return delivery;
  }

  async fillDelivery({ postalCode, street, exteriorNumber }, { registered = false } = {}) {
    const postal = this.page.getByRole("textbox", { name: /postal|c[oó]digo postal/i });
    const rendered = await postal.waitFor({ state: "visible", timeout: 20000 })
      .then(() => true).catch(() => false);
    if (!rendered) {
      // S1 occasionally leaves Delivery as an endless skeleton after its
      // dynamic form errors. One reload is safe here: no order was submitted.
      if (!/CHECKOUT_STEP_DELIVERY/.test(this.page.url())) {
        throw new Error("MX Delivery form did not render and checkout left the Delivery step.");
      }
      await this.page.reload({ waitUntil: "domcontentloaded", timeout: 60000 });
      await postal.waitFor({ state: "visible", timeout: 60000 }).catch(() => {
        throw new Error("MX Delivery form remained an unrendered skeleton after one reload; check S1 dynamic-form errors.");
      });
    }
    // EPP restores the postcode and region but not necessarily its colonia
    // options. Re-enter the same value through an empty field to request fresh
    // options; a cached region alone is not sufficient delivery evidence.
    if (this.storefront && await postal.inputValue() === postalCode) {
      await postal.fill("");
      await postal.press("Tab");
    }
    const addressResponse = this.page.waitForResponse(
      (response) =>
        response.url().includes("getAddressForWardPostCode") &&
        response.url().includes(`postCode=${postalCode}`),
      { timeout: 60000 }
    );
    await postal.fill(postalCode);
    await postal.press("Tab");
    const response = await addressResponse;
    if (response.status() !== 200) {
      throw new Error(`MX postal-code lookup returned HTTP ${response.status()}.`);
    }

    const colonia = this.page.getByRole("combobox", { name: /Colonia/i });
    await colonia.waitFor({ state: "visible", timeout: 30000 });
    await colonia.click();
    const options = this.page.getByRole("option").filter({ visible: true });
    await options.first().waitFor({ state: "visible", timeout: 30000 });
    const selectedColonia = (await options.first().innerText()).trim();
    await options.first().click();

    await this.page.waitForFunction(() => {
      const district = document.querySelector('input[name="district"], input[aria-label="district"]');
      const region = document.querySelector('input[name="regionIso"], input[aria-label="regionIso"]');
      return Boolean(district?.value && region?.value);
    }, null, { timeout: 30000 });

    await this.page.getByRole("textbox", { name: "line2" }).fill(street);
    await this.page.getByRole("textbox", { name: "line1" }).fill(exteriorNumber);

    await this.selectNoInvoice();

    const result = {
      lookupStatus: response.status(),
      selectedColonia,
      district: await this.readField("district"),
      region: await this.readField("regionIso"),
    };
    if ((await postal.inputValue()) !== postalCode) throw new Error("MX postal code was not retained.");
    if ((await this.page.getByRole("textbox", { name: "line2" }).inputValue()) !== street) {
      throw new Error("MX street was not retained.");
    }
    if ((await this.page.getByRole("textbox", { name: "line1" }).inputValue()) !== exteriorNumber) {
      throw new Error("MX exterior number was not retained.");
    }
    if (!result.district || !result.region) {
      throw new Error("MX postal lookup did not populate district and region.");
    }
    const visibleSaveAddress = this.page
      .getByRole("checkbox", { name: /Guardar.*(direcci[oó]n|env[ií]o)/i })
      .filter({ visible: true });
    if (await visibleSaveAddress.count()) {
      if (!registered) {
        throw new Error("Guest checkout unexpectedly exposed address persistence.");
      }
      for (let index = 0; index < await visibleSaveAddress.count(); index += 1) {
        const checkbox = visibleSaveAddress.nth(index);
        if (await checkbox.isChecked()) await checkbox.uncheck({ force: true });
      }
    }
    // S2 Base Store can clear the colonia while the remaining address/invoice
    // fields settle. Do not continue with a populated district but empty ward.
    // Re-select only the exact native option accepted above; never substitute.
    if (!this.storefront && typeof this.page.url === "function" &&
        /^https:\/\/stg2\.shop\.samsung\.com\/mx\/checkout\/one(?:\?|$)/.test(this.page.url())) {
      if (!(await colonia.innerText()).trim()) {
        await colonia.click();
        const sameOption = this.page.getByRole("option", { name: selectedColonia, exact: true })
          .filter({ visible: true });
        await sameOption.first().waitFor({ state: "visible", timeout: 30000 });
        await sameOption.first().click();
      }
      if ((await colonia.innerText()).trim() !== selectedColonia) {
        throw new Error("MX Delivery colonia was not retained after address completion.");
      }
    }
    return result;
  }

  async readField(name) {
    const field = this.page.getByRole("textbox", { name }).first();
    if (!(await field.isVisible().catch(() => false))) return null;
    return field.inputValue();
  }

  async validateCheckoutSummary(sku) {
    await this.page.getByText(sku, { exact: true }).first().waitFor({
      state: "attached",
      timeout: 30000,
    });
    await this.page.getByRole("heading", { level: 3 }).filter({ visible: true }).first().waitFor({
      state: "visible",
      timeout: 30000,
    });
    await this.page.getByText(/Subtotal/i).first().waitFor({ state: "visible" });
    await this.page.getByText(/Total/i).first().waitFor({ state: "visible" });
  }

  async preventEppAddressSave() {
    const save = this.page.locator('input[name="saveInAddressBook"]');
    if (!await save.count() || !await save.isChecked()) return;
    if (await save.isDisabled()) {
      // The inactive new-address form in pymesmx retains a checked, disabled
      // input while a saved shipping address is selected. Never toggle it.
      const delivery = this.page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      const selected = delivery.locator('input[name="addressOptionShipping"]:checked');
      const addresses = delivery.locator('app-customer-address-v2 app-address-list-v2');
      if (this.storefront.market === 'MX' && this.storefront.environment === 'S2' &&
          this.storefront.program === 'pymesmx' && !await save.isVisible() &&
          await selected.count() === 1 && await selected.getAttribute('value') === 'SAVED_ADDRESS' &&
          await addresses.isVisible() && await addresses.getByRole('radio', { checked: true }).count() === 1) return;
      throw new Error('EPP checkout cannot confirm a non-persistent delivery address.');
    }
    await save.uncheck({ force: true });
    if (await save.isChecked()) throw new Error('EPP checkout must not persist the delivery address.');
  }

  async selectDeliveryAndContinue(verifyStandard) {
    if (new URL(this.page.url()).hostname === "stg2.shop.samsung.com") {
      const scheduledDelivery = this.page.getByText(/^Entrega Programada(?:\s*Tooltip)?$/i).filter({ visible: true }).first();
      const scheduledLayout = await scheduledDelivery
        .waitFor({ state: "visible", timeout: 10000 })
        .then(() => true)
        .catch(() => false);
      // On MX Base S2 a phone can offer both modes without a One Stop
      // installation service. Prefer an enabled Standard radio and keep the
      // same checked-state and server acknowledgement checks below.
      const standardAvailable = scheduledLayout && !this.storefront &&
        new URL(this.page.url()).pathname === '/mx/checkout/one' &&
        await this.page.locator('label').filter({ hasText: /Entrega Est[aá]ndar/i })
          .filter({ visible: true }).evaluateAll(labels => labels.some(label => {
            const input = label.control || label.querySelector('input[type="radio"]');
            return input?.type === 'radio' && input.matches(':enabled');
          }));
      if (scheduledLayout && !standardAvailable) {
        if (verifyStandard) throw new Error("MX EPP Standard selection required before checkout.");
        await this.selectS2ScheduledDeliveryAndContinue();
        return;
      }
    }

    const legacyStandardDeliveryCards = this.page
      .locator("label")
      .filter({ hasText: this.storefront ? /Entrega Est[aá]ndar|^Standard Delivery Marketplace\b/i : /Entrega Est[aá]ndar/i })
      .filter({ visible: true });
    const deliveryEta = this.page
      .getByText(/Recibir[aá]s tu producto|Enviaremos tu producto/i)
      .filter({ visible: true })
      .first();

    // The proven EPP S1 Marketplace template exposes a selectable Standard
    // radio without an ETA. Require its unique rendered card; do not accept
    // the two identically named generic Marketplace options or guess a mode.
    const marketplaceStandard = this.storefront
      ? this.page.locator('label').filter({hasText:/^Standard Delivery Marketplace\b/i}).filter({visible:true})
      : null;
    // Observed pymesmx S2 applies one regional Standard option without a radio
    // or ETA. Prove that exact rendered option and its active region below;
    // the acknowledged Continue still proves the server accepted delivery.
    const appliedEppStandard=this.storefront?.market==='MX'&&this.storefront.environment==='S2'&&this.storefront.program==='pymesmx'
      ? this.page.getByRole('listitem').filter({hasText:/^\s*Entrega Est[aá]ndar[\s\S]*V[aá]lido para Regi[oó]n Metropolitana/i}).filter({visible:true})
      : null;
    const appliedEppCount=appliedEppStandard?await appliedEppStandard.count():0;
    const marketplaceCount=marketplaceStandard?await marketplaceStandard.count():0;
    if(appliedEppCount>1)throw new Error('EPP regional Standard delivery requires exactly one applied option.');
    if (!marketplaceCount&&!appliedEppCount) {
      await deliveryEta.waitFor({ state: "visible", timeout: 60000 });
    } else if (marketplaceCount>1) {
      throw new Error('EPP Marketplace delivery requires exactly one Standard delivery card.');
    }
    const legacyCardCount = await legacyStandardDeliveryCards.count();
    let selectedDeliveryMode;
    if (legacyCardCount) {
      if (legacyCardCount !== 1) {
        throw new Error(
          `MX Delivery expected exactly one visible Standard delivery card; found ${legacyCardCount}.`
        );
      }

      const standardDeliveryCard = legacyStandardDeliveryCards.first();
      if(this.storefront){
        const marketplaceUpdate = marketplaceStandard && await marketplaceStandard.count()
          ? this.page.waitForResponse(response => {
            const url=new URL(response.url());
            const root=new URL(this.storefront.rootUrl);
            const site=root.pathname.split('/').filter(Boolean)[2];
            return response.request().method()==='POST' &&
              url.origin===`https://${this.storefront.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com` &&
              url.pathname===`/tokocommercewebservices/v2/${site}/users/current/carts/current/deliverymodes/update`;
          },{timeout:30000}) : null;
        marketplaceUpdate?.catch(()=>{});
        // EPP stages this choice locally and commits it with checkout/update
        // on Continue. It need not emit Base Store's deliverymodes/update POST.
        await standardDeliveryCard.click();
        const selected=await standardDeliveryCard.evaluate(card=>Boolean(card.control?.checked||card.querySelector('input[type="radio"]')?.checked));
        if(!selected)throw new Error('EPP delivery card did not become selected.');
        if(marketplaceUpdate){
          const response=await marketplaceUpdate;
          if(!response.ok()||await response.finished())throw new Error('EPP Marketplace delivery update was not acknowledged; Continue was not clicked.');
        }
      }else{
      // Clicking an already checked radio does not change the mode and need
      // not emit another update. Never wait for a request no action requires.
      const alreadySelected = await standardDeliveryCard.evaluate(
        card => Boolean(card.control?.checked || card.querySelector('input[type="radio"]')?.checked)
      );
      const deliveryModeUpdate = alreadySelected ? null : this.page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          /\/users\/current\/carts\/current\/deliverymodes\/update(?:\?|$)/.test(
            new URL(response.url()).pathname
          ),
        { timeout: 30000 }
      );
      deliveryModeUpdate?.catch(() => {});
      if (!alreadySelected) await standardDeliveryCard.click();
      const selected = await this.page
        .waitForFunction(
          (card) => Boolean(card.control?.checked || card.querySelector('input[type="radio"]')?.checked),
          await standardDeliveryCard.elementHandle(),
          { timeout: 30000 }
        )
        .then(() => true)
        .catch(() => false);
      if (!selected) throw new Error("MX Standard delivery card did not become selected.");
      const deliveryModeResponse = deliveryModeUpdate ? await deliveryModeUpdate : null;
      if (deliveryModeResponse && !deliveryModeResponse.ok()) {
        throw new Error(
          `MX Standard delivery update failed with HTTP ${deliveryModeResponse.status()}.`
        );
      }
      }
      selectedDeliveryMode = "Entrega Estándar";
    } else {
      // S2 can expose a single already-applied delivery mode (for example
      // "Pre Venta") without a radio/label. Prove the mode is both present in
      // the delivery list and its active delivery region before continuing.
      const deliveryOptions = appliedEppCount?appliedEppStandard:this.page
        .getByRole("listitem")
        .filter({ hasText: /(?:Pre Venta|Entrega Est[aá]ndar)[\s\S]*(?:Recibir[aá]s|Enviaremos)/i })
        .filter({ visible: true });
      await deliveryOptions.first().waitFor({ state: "visible", timeout: 30000 });
      const optionCount = await deliveryOptions.count();
      if (optionCount !== 1) {
        throw new Error(`MX Delivery expected exactly one applied delivery option; found ${optionCount}.`);
      }
      const optionText = (await deliveryOptions.first().innerText()).replace(/\s+/g, " ").trim();
      selectedDeliveryMode = optionText.match(/Pre Venta|Entrega Est[aá]ndar/i)?.[0];
      if (!selectedDeliveryMode) {
        throw new Error(`MX Delivery option was not recognized: ${optionText}`);
      }
      const summaryMode = this.page
        .getByRole("region", { name: /^2\. M[eé]todo de Entrega$/i })
        .getByText(new RegExp(selectedDeliveryMode, "i"))
        .filter({ visible: true });
      await summaryMode.first().waitFor({ state: "visible", timeout: 30000 });
    }

    // The product-condition acknowledgement is also required by Base Store.
    // Accept only this explicit condition, leaving optional subscriptions alone.
    const acknowledgement=this.page.getByRole('checkbox',{name:/Reconozco y acepto/i}).filter({visible:true});
    const acknowledgementCount=await acknowledgement.count();
    if(acknowledgementCount>1)throw new Error('MX Delivery expected at most one product-condition acknowledgement.');
    if(acknowledgementCount&&!(await acknowledgement.isChecked()))await acknowledgement.check({force:true});
    if (this.storefront) await this.preventEppAddressSave();
    if (verifyStandard) await verifyStandard(selectedDeliveryMode, acknowledgement);
    const resolveContinueButton = async () => {
      const buttons = this.page
        .getByRole("button", { name: /^Continuar$/i })
        .filter({ visible: true });
      await buttons.first().waitFor({ state: "visible", timeout: 30000 });
      const count = await buttons.count();
      if (count !== 1) {
        throw new Error(`MX Delivery expected exactly one visible Continue button; found ${count}.`);
      }

      const button = buttons.first();
      await button.scrollIntoViewIfNeeded();
      await button.waitFor({ state: "visible", timeout: 30000 });
      if (!(await button.isEnabled())) {
        throw new Error("MX Delivery continue remained disabled.");
      }
      await button.click({ trial: true });

      return this.page
        .getByRole("button", { name: /^Continuar$/i })
        .filter({ visible: true })
        .first();
    };

    const observeTransition = async (timeout) => this.page
      .waitForFunction(
        () => {
          const isVisible = (element) => {
            const style = window.getComputedStyle(element);
            const bounds = element.getBoundingClientRect();
            return (
              style.visibility !== "hidden" &&
              style.display !== "none" &&
              style.opacity !== "0" &&
              bounds.width > 0 &&
              bounds.height > 0
            );
          };
          const visibleElements = Array.from(document.querySelectorAll("body *")).filter(isVisible);

          if (
            visibleElements.some((element) =>
              /^Por favor, selecciona una opci[oó]n de entrega\.?$/i.test(
                element.textContent?.trim() || ""
              )
            )
          ) {
            return "DELIVERY_SELECTION_ERROR";
          }

          if (window.location.href.includes("CHECKOUT_STEP_PAYMENT")) {
            return "PAYMENT";
          }

          const paymentRegions = Array.from(
            document.querySelectorAll('[role="region"], [role="tabpanel"]')
          );
          const visiblePaymentRegion = paymentRegions.find((region) => {
            if (!isVisible(region) || region.getAttribute("aria-hidden") === "true") return false;

            const labelledBy = region.getAttribute("aria-labelledby");
            const label = [
              region.getAttribute("aria-label") || "",
              labelledBy ? document.getElementById(labelledBy)?.textContent || "" : "",
              region.querySelector("h1, h2, h3, h4, h5, h6")?.textContent || "",
            ].join(" ");
            if (!/3\.\s*M[eé]todos de Pago/i.test(label)) return false;

            return Array.from(
              region.querySelectorAll('button, input, iframe, [role="button"], [role="tab"]')
            ).some(isVisible);
          });
          if (visiblePaymentRegion) return "PAYMENT";

          return null;
        },
        null,
        { timeout }
      )
      .then((result) => result.jsonValue())
      .catch((error) => {
        if (error?.name === "TimeoutError") return "NO_TRANSITION";
        throw error;
      });

    const firstContinue = await resolveContinueButton();
    if(this.storefront){
      await continueMxDeliveryToPayment(this.page,firstContinue,{storefront:this.storefront});
      return;
    }
    const firstTransition = await readiness.observeMxDeliveryWrite(this.page, async () => {
      await firstContinue.click();
      return observeTransition(15000);
    });

    if (firstTransition === "PAYMENT") return;
    if (firstTransition === "DELIVERY_SELECTION_ERROR") {
      throw new Error("MX Standard delivery was rejected after Continue.");
    }

    if (!this.page.url().includes("CHECKOUT_STEP_DELIVERY")) {
      throw new Error(`MX Delivery Continue reached an unexpected URL: ${this.page.url()}`);
    }

    const stillSelected = legacyCardCount
      ? await legacyStandardDeliveryCards.first().evaluate(
        (card) => Boolean(card.control?.checked || card.querySelector('input[type="radio"]')?.checked)
      )
      : await this.page
        .getByRole("region", { name: /^2\. M[eé]todo de Entrega$/i })
        .getByText(new RegExp(selectedDeliveryMode, "i"))
        .filter({ visible: true })
        .first()
        .isVisible();
    if (!stillSelected) {
      throw new Error("MX Standard delivery became unselected after the first Continue attempt.");
    }

    const selectionAlert = this.page
      .getByText(/^Por favor, selecciona una opci[oó]n de entrega\.?$/i)
      .filter({ visible: true });
    if (await selectionAlert.count()) {
      throw new Error("MX Standard delivery was rejected after Continue.");
    }

    const secondContinue = await resolveContinueButton();
    await secondContinue.click();
    const secondTransition = await observeTransition(90000);

    if (secondTransition === "DELIVERY_SELECTION_ERROR") {
      throw new Error("MX Standard delivery was rejected after Continue.");
    }
    if (secondTransition !== "PAYMENT") {
      if (this.page.url().includes("CHECKOUT_STEP_DELIVERY")) {
        throw new Error(
          "MX Delivery Continue remained on Delivery after re-scroll and second controlled click."
        );
      }
      throw new Error(`MX Delivery Continue reached an unexpected URL: ${this.page.url()}`);
    }
  }

  async selectNoInvoice() {
    const noInvoice = this.page.getByRole("radio", { name: "No", exact: true });
    const noInvoiceId = await noInvoice.getAttribute("id");
    if (!noInvoiceId) throw new Error("MX invoice option No has no associated input id.");
    const noInvoiceLabel = this.page.locator(`label[for="${noInvoiceId}"]`);
    await noInvoiceLabel.waitFor({ state: "visible", timeout: 30000 });
    await noInvoiceLabel.click();
    if (!(await noInvoice.isChecked())) {
      throw new Error("MX invoice option No was not selected by the checkout model.");
    }
  }

  async selectBoundDeliveryOption(textPattern, description) {
      const text = this.page.getByText(textPattern).filter({ visible: true }).first();
      await text.waitFor({ state: "visible", timeout: 60000 });
      const nativeLabel = text.locator('xpath=ancestor::label[1]');
      if (await nativeLabel.count() === 1) {
        const id = await nativeLabel.getAttribute('for');
        if (id) {
          const control = this.page.locator(`input[id=${JSON.stringify(id)}]`);
          if (await control.count() !== 1 || !['radio','checkbox'].includes(await control.getAttribute('type'))) {
            throw new Error(`MX S2 ${description} has no unique bound choice control.`);
          }
          if (await control.isDisabled()) throw new Error(`MX S2 ${description} is disabled.`);
          await nativeLabel.scrollIntoViewIfNeeded();
          await nativeLabel.click();
          await this.page.waitForFunction(controlId => document.getElementById(controlId)?.checked === true, id, {timeout:30000});
          return;
        }
      }
      const container = text.locator(
        "xpath=ancestor::label[1] | xpath=ancestor::*[@role='radio'][1] | xpath=ancestor::*[self::div or self::li][.//input][1]"
      );
      await container.scrollIntoViewIfNeeded();
      await container.click();
      await container.locator('input:checked, [aria-checked="true"]').first()
        .waitFor({ state: "attached", timeout: 30000 })
        .catch(() => { throw new Error(`MX S2 ${description} did not remain selected.`); });
  }

  async selectS2ScheduledDeliveryAndContinue() {
    const selectOption = (pattern, description) => this.selectBoundDeliveryOption(pattern, description);
    await selectOption(/^Entrega Programada(?:\s*Tooltip)?$/i, "scheduled delivery");
    await selectOption(/^One Stop Service$/i, "One Stop Service");

    const scheduleHeading = this.page.getByText(/Elige una fecha y hora para agendar tu servicio/i);
    await scheduleHeading.waitFor({ state: "visible", timeout: 60000 });
    const firstDate = scheduleHeading.locator(
      "xpath=following::*[self::label or @role='radio' or .//input[@type='radio']][1]"
    );
    await firstDate.scrollIntoViewIfNeeded();
    await firstDate.click();
    await firstDate.locator('input:checked, [aria-checked="true"]').first()
      .waitFor({ state: "attached", timeout: 30000 })
      .catch(() => { throw new Error("MX S2 first available service date did not remain selected."); });

    const noInvoice = this.page.getByRole("radio", { name: /^No$/i }).filter({ visible: true }).first();
    if (await noInvoice.count()) {
      if (!(await noInvoice.isChecked())) await noInvoice.check({ force: true });
      if (!(await noInvoice.isChecked())) throw new Error("MX S2 invoice option No did not remain selected.");
    }

    const continueButton = this.page.getByRole("button", { name: /^Continuar$/i }).filter({ visible: true }).first();
    await continueButton.scrollIntoViewIfNeeded();
    if (!(await continueButton.isEnabled())) {
      throw new Error("MX S2 Delivery continue remained disabled after delivery, service and date selection.");
    }
    await Promise.all([
      this.page.waitForURL(/CHECKOUT_STEP_PAYMENT/, { timeout: 120000 }),
      continueButton.click(),
    ]);
  }

  async inspectPayment() {
    const paymentRegion = this.page.getByRole("region", { name: /3\. M[eé]todos de Pago/i });
    const buttons = paymentRegion.getByRole("button");
    await buttons.first().waitFor({ state: "visible", timeout: 60000 });
    return buttons.evaluateAll((items) =>
      items
        .filter((item) => item.offsetParent !== null)
        .map((item) => ({
          label: item.textContent?.replace(/\s+/g, " ").trim(),
          attributes: Object.fromEntries(
            [...item.attributes]
              .filter((attribute) => /^(id|name|value|data-|aria-)/i.test(attribute.name))
              .map((attribute) => [attribute.name, attribute.value])
          ),
        }))
        .filter((item) => item.label)
    );
  }

  async selectPaymentMode(name) {
    const button = this.page.getByRole("button", { name }).first();
    await button.waitFor({ state: "visible", timeout: 30000 });
    await button.click();
    if ((await button.getAttribute("aria-expanded")) !== "true") {
      throw new Error(`MX payment mode ${name} did not expand.`);
    }
    const panelId = await button.getAttribute("aria-controls");
    if (!panelId) throw new Error(`MX payment mode ${name} has no controlled panel.`);
    const panel = this.page.locator(`[id="${panelId}"]`);
    await panel.waitFor({ state: "visible", timeout: 30000 });
    return {
      panel,
      actions: await this.page.getByRole("button").evaluateAll((buttons) =>
        buttons
          .filter((item) => item.offsetParent !== null)
          .map((item) => item.textContent?.replace(/\s+/g, " ").trim())
          .filter((label) => /Continuar|Pagar|Realizar/i.test(label || ""))
      ),
    };
  }

  async validatePaymentPage({ postalCode }) {
    await this.page.getByRole("region", { name: /3\. M[eé]todos de Pago/i }).waitFor({
      state: "visible",
      timeout: 60000,
    });
    const summary = this.page.getByRole("heading", { name: /Resumen de tu pedido/i });
    await summary.waitFor({ state: "visible", timeout: 30000 });
    const summaryText = await summary.locator("..").innerText();
    for (const label of ["Subtotal", "IVA"]) {
      if (!summaryText.includes(label)) throw new Error(`MX Payment summary omitted ${label}.`);
    }
    await this.page.getByRole("heading", { name: /Total con IVA/i }).waitFor({
      state: "visible",
      timeout: 30000,
    });
    await this.page.getByRole("tab", { name: new RegExp(postalCode) }).waitFor({
      state: "visible",
      timeout: 30000,
    });
    await this.page.getByRole("contentinfo").waitFor({ state: "visible", timeout: 30000 });
  }
}
