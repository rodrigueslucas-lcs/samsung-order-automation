import BasePage from './BasePage';
import { expect } from '@playwright/test';
import peCartRemovalReadback from '../utils/peCartRemovalReadback.cjs';

export default class CartPage extends BasePage {
  constructor(page, options = {}) {
    super(page);

    this.cartUrl = options.cartUrl || 'https://stg2.shop.samsung.com/pe/cart';
    this.storefront = options.storefront || null;
    this.sku = options.sku || 'RB45DG6300B1PE';
    this.allowPromotionalGifts = options.allowPromotionalGifts === true;

    this.continueButton = page.getByRole('button', {
      name: options.checkoutButtonPattern || /^continuar$/i
    });

    this.cartPageTitle = page.getByText(options.cartPageTitlePattern || /Tienes 1 producto en tu carrito/i);
    this.cartProductSku = page.getByText(this.sku, { exact: true });
    this.cartProductName = options.productNamePattern === null
      ? null
      : page.getByRole('heading', {
        name: options.productNamePattern || /Refrigeradora Bottom Freezer/i
      });

    this.orderSummaryTitle = page.getByRole('heading', {
      name: options.orderSummaryPattern || /Resumen de la orden/i
    });

    this.summaryProductPattern = options.summaryProductPattern || null;
    this.subtotalLabel = page.getByText('Subtotal', { exact: true });

    this.totalTitle = page.getByRole('heading', {
      name: options.totalPattern || /^Total$/i
    });
    this.currencyPattern = options.currencyPattern || /S\/\s*[\d,.]+/;
    this.guestEmailPattern = options.guestEmailPattern || /ingresa tu correo|correo electr[oó]nico/i;
    this.footerAccountPattern = options.footerAccountPattern || 'Cuenta';
  }

  async openCart() {
    await this.page.goto(this.cartUrl, { waitUntil: 'domcontentloaded' });
    await this.screenshot('02-cart-page');
  }

  async clearPeCartAndConfirmEmpty() {
    const target = new URL(this.cartUrl);
    if (!['stg.shop.samsung.com', 'stg2.shop.samsung.com'].includes(target.hostname) || target.pathname !== '/pe/cart') {
      throw new Error('PE cart cleanup is restricted to the PE S1/S2 staging cart.');
    }
    const apiOrigin = target.hostname === 'stg.shop.samsung.com'
      ? 'https://s1-smb-api-cdn.ecom-stg.samsung.com'
      : 'https://s2-smb-api-cdn.ecom-stg.samsung.com';
    const cartPath = '/tokocommercewebservices/v2/pe/users/current/carts/current';
    const browserCart = this.page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === 'GET' && url.origin === apiOrigin && url.pathname === cartPath;
    }, { timeout: 60000 });
    await this.openCart();
    const observed = await browserCart;
    if (observed.status() !== 200) throw new Error(`PE setup cart returned HTTP ${observed.status()}.`);
    const apiUrl = new URL(observed.url());
    const request = this.page.context().request;
    const options = { headers: { origin: target.origin, referer: target.href }, timeout: 15000, failOnStatusCode: false };
    const readCart = async () => {
      const response = await request.get(apiUrl.href, options);
      if (!response.ok()) throw new Error(`PE setup cart read returned HTTP ${response.status()}.`);
      const cart = await response.json();
      if (cart.type !== 'cartWsDTO' || !Array.isArray(cart.entries) || cart.entries.length > 10 ||
        cart.entries.some(entry => !Number.isInteger(entry.entryNumber) || entry.entryNumber < 0)) {
        throw new Error('PE setup cart has an unexpected entry schema or exceeds the 10-row safety limit.');
      }
      return cart;
    };
    // This is setup for registered address/payment cases, not the cart-removal
    // UI scenario. Build #132 confirmed that the UI can close without a DELETE.
    // Use the observed, environment-scoped current-cart API and prove readback.
    let cart = await readCart();
    for (let removed = 0; cart.entries.length && removed < 10; removed += 1) {
      // Removing the highest index avoids confusing a reindexed remaining row
      // with the entry we just removed.
      const { entryNumber, removed: isRemoved } = peCartRemovalReadback.peRemovalTarget(cart);
      const entryUrl = new URL(apiUrl);
      entryUrl.pathname += `/entries/${entryNumber}`;
      cart = await peCartRemovalReadback.removePeEntryAndReadBack({
        remove: () => request.delete(entryUrl.href, options), readCart, entryNumber, removed: isRemoved,
        pause: ms => this.page.waitForTimeout(ms),
      });
    }
    if (cart.entries.length) throw new Error('PE cart cleanup exceeded the 10-row safety limit.');
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    const main = this.page.getByRole('main');
    await main.getByText(/carrito.*vac[ií]o|no hay productos|cart.*empty/i).first()
      .waitFor({ state: 'visible', timeout: 30000 });
    await expect(main.getByRole('button', { name: /^Remove$|^Eliminar$/i }).filter({ visible: true })).toHaveCount(0);
  }

  async loadMxCartState() {
    const {apiOrigin,cartPath}=require('../utils/mxStorefrontScope.cjs').resolveMxStorefrontScope(this.cartUrl,this.storefront,'cart');
    if(this.storefront&&this.observedCartResponse){
      const observed=this.observedCartResponse,u=new URL(observed.url());
      if(u.origin!==apiOrigin||u.pathname!==cartPath||observed.request().method()!=='GET')throw new Error('MX EPP observed cart belongs to another endpoint.');
      const authorization=await observed.request().headerValue('authorization');
      const response=await this.page.context().request.get(apiOrigin+cartPath,{headers:{origin:new URL(this.cartUrl).origin,referer:this.cartUrl,...(authorization?{authorization}:{})},timeout:15000,maxRedirects:0}).catch(()=>{throw new Error('MX EPP cart read failed; request details suppressed.');});
      if(!response.ok())throw new Error(`MX EPP cart read returned HTTP ${response.status()}.`);
      const cart=await response.json();
      if(!Array.isArray(cart.entries))throw new Error('MX EPP cart entries were not proven.');
      return{productEntries:cart.entries.filter(entry=>entry.product?.code&&!entry.isHideForDisplay&&!entry.serviceEntry)};
    }

    const currentCartResponse = this.page.waitForResponse(
      (response) => {
        const url = new URL(response.url());
        return response.request().method() === 'GET' &&
          url.origin===apiOrigin && url.pathname===cartPath;
      },
      { timeout: 60000 }
    );
    await this.page.goto(this.cartUrl, { waitUntil: 'domcontentloaded' });
    const response = await currentCartResponse;
    if (response.status() !== 200) {
      throw new Error(`MX current-cart request returned HTTP ${response.status()}.`);
    }

    let cart;
    let bodyTimer;
    try {
      cart = await Promise.race([
        response.json(),
        new Promise((_, reject) => {
          bodyTimer = setTimeout(() => reject(new Error('MX current-cart browser response body timed out.')), 15000);
        }),
      ]);
    } catch (error) {
      const message = String(error?.message || error);
      const bodyUnavailable =
        /Network\.getResponseBody|No resource with given identifier|browser response body timed out/i.test(message);

      if (!bodyUnavailable) {
        throw error;
      }

      const fallbackResponse = await this.page.context().request.get(response.url(), {
        failOnStatusCode: false,
        timeout: 15000,
      });

      if (!fallbackResponse.ok()) {
        throw new Error(
          `MX current-cart fallback request returned HTTP ${fallbackResponse.status()}.`
        );
      }

      cart = await fallbackResponse.json();
    } finally {
      clearTimeout(bodyTimer);
    }

    await this.page.getByRole('main').waitFor({ state: 'attached', timeout: 30000 });
    const productEntries = (cart.entries || []).filter(
      (entry) => entry.product?.code && !entry.isHideForDisplay && !entry.serviceEntry
    );
    return { productEntries };
  }

  async confirmMxCartRemoval(confirmButton, dialog, entryNumber) {
    if (!Number.isInteger(entryNumber) || entryNumber < 0) {
      throw new Error('MX cart removal requires a valid observed entry number.');
    }
    const {apiOrigin,cartPath}=require('../utils/mxStorefrontScope.cjs').resolveMxStorefrontScope(this.cartUrl,this.storefront,'cart');
    const removal = this.page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === 'DELETE' && url.origin === apiOrigin &&
        url.pathname === `${cartPath}/entries/${entryNumber}`;
    }, { timeout: 120000 });
    const [response] = await Promise.all([removal, confirmButton.click()]);
    if (!response.ok()) throw new Error(`MX cart removal returned HTTP ${response.status()}; no mutation was retried.`);
    if (await response.finished()) throw new Error('MX cart removal response was interrupted; no mutation was retried.');
    await dialog.waitFor({ state: 'hidden', timeout: 30000 });
  }

  async clearMxCartAndConfirmEmpty() {
    const removedSkus = new Set();
    for (let removed = 0; removed < 20; removed += 1) {
      const { productEntries } = await this.loadMxCartState();
      const main = this.page.getByRole('main');
      const removeButtons = main.getByRole('button', { name: /^Remove$|^Eliminar$/i });
      const emptyCart = main.getByRole('heading', { name: /(?:Su|Tu) carrito est[aá] vac[ií]o/i });

      if (!productEntries.length) {
        await emptyCart.waitFor({ state: 'visible', timeout: 30000 });
        if (await removeButtons.count()) {
          throw new Error('MX cart API is empty but a visible product row is still rendered.');
        }
        return;
      }

      const sku = productEntries[0].product.code;
      if (removedSkus.has(sku)) {
        throw new Error(`MX cart removal did not persist for ${sku}; no mutation was retried.`);
      }
      const skuLabels = main.getByText(sku, { exact: true }).filter({ visible: true });
      await skuLabels.first().waitFor({ state: 'visible', timeout: 30000 });
      if ((await skuLabels.count()) !== 1) {
        throw new Error(`MX cart expected exactly one visible row for ${sku}.`);
      }

      const item = skuLabels.first().locator(
        "xpath=ancestor::*[.//input[@aria-label='Quantity'] and .//button[@aria-label='Remove']][1]"
      );
      const removeButton = item.getByRole('button', { name: /^Remove$/i });
      await removeButton.waitFor({ state: 'visible', timeout: 30000 });
      if ((await removeButton.count()) !== 1) {
        throw new Error(`MX cart row for ${sku} does not expose exactly one Remove button.`);
      }

      await removeButton.click();

      const semanticDialog = this.page
        .getByRole('dialog')
        .or(this.page.getByRole('alertdialog'))
        .filter({ hasText: /Eliminar producto del carrito/i });
      const dialogFromTitle = this.page
        .getByText(/^Eliminar producto del carrito$/i)
        .filter({ visible: true })
        .locator(
          "xpath=ancestor::*[.//button[normalize-space()='Sí' or normalize-space()='Si']][1]"
        );
      const dialog = semanticDialog
        .or(dialogFromTitle)
        .filter({ visible: true });
      await dialog.first().waitFor({ state: 'visible', timeout: 30000 });
      if ((await dialog.count()) !== 1) {
        throw new Error(`MX cart expected one visible removal dialog for ${sku}.`);
      }

      const confirmButton = dialog.first().getByRole('button', { name: /^S[ií]$/i });
      await confirmButton.waitFor({ state: 'visible', timeout: 30000 });
      if ((await confirmButton.count()) !== 1) {
        throw new Error(`MX cart removal dialog for ${sku} does not expose exactly one Sí button.`);
      }

      await this.confirmMxCartRemoval(confirmButton, dialog.first(), productEntries[0].entryNumber);
      removedSkus.add(sku);
    }
    // The final removal may render the empty cart just after the last API
    // snapshot. Accept only the observed empty UI with no removable rows.
    const main = this.page.getByRole('main');
    const emptyCart = main.getByRole('heading', { name: /(?:Su|Tu) carrito est[aá] vac[ií]o/i });
    if (await emptyCart.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false)) {
      if (await main.getByRole('button', { name: /^Remove$|^Eliminar$/i }).count()) {
        throw new Error('MX cart rendered an empty state together with removable product rows.');
      }
      return;
    }
    throw new Error('MX cart cleanup exceeded the 20-item safety limit.');
  }

  async validateControlledSingleSku(sku, { allowPromotionalGifts = this.allowPromotionalGifts } = {}) {
    const { productEntries } = await this.loadMxCartState();
    const controlledEntries = allowPromotionalGifts ? productEntries.filter(entry => !(
      entry.product.code !== sku && entry.giveAway === true &&
      Number(entry.quantity) === 1 && entry.basePrice?.value === 0 && entry.totalPrice?.value === 0
    )) : productEntries;
    if (
      controlledEntries.length !== 1 ||
      controlledEntries[0].product.code !== sku ||
      Number(controlledEntries[0].quantity) !== 1
    ) {
      const summary = productEntries.map((entry) => ({
        sku: entry.product.code,
        quantity: entry.quantity,
      }));
      throw new Error(
        `Controlled MX cart requires only ${sku} quantity 1; found ${JSON.stringify(summary)}.`
      );
    }

    const main = this.page.getByRole('main');
    const skuLabel = main.getByText(sku, { exact: true });
    await skuLabel.waitFor({ state: 'visible', timeout: 30000 });
    if ((await skuLabel.count()) !== 1) {
      throw new Error(`Controlled MX cart expected one rendered ${sku} row.`);
    }

    // MX cart items have no semantic row role or stable item data attribute.
    // The nearest ancestor owning this SKU's Quantity and Remove controls is the item boundary.
    const item = skuLabel.locator(
      "xpath=ancestor::*[.//input[@aria-label='Quantity'] and .//button[@aria-label='Remove']][1]"
    );
    const quantity = item.getByRole('textbox', { name: 'Quantity' });
    const remove = item.getByRole('button', { name: /^Remove$/i });
    await quantity.waitFor({ state: 'visible', timeout: 30000 });
    if ((await quantity.inputValue()) !== '1' || (await remove.count()) !== 1) {
      throw new Error(`Rendered MX cart row for ${sku} is not exactly quantity 1.`);
    }
    if ((await main.getByRole('button', { name: /^Remove$|^Eliminar$/i }).count()) !== 1) {
      throw new Error('Controlled MX cart rendered more than one product row.');
    }
  }

  async validateCartPage() {
    const expectedPath = new URL(this.cartUrl).pathname;
    await this.page.waitForURL((url) => url.pathname === expectedPath, {
      timeout: 30000
    });

    await this.cartPageTitle.waitFor({
      state: 'visible',
      timeout: 30000
    });

    await this.screenshot('cart-page-visible');
  }

  async validateProductInCart() {
    await this.cartProductSku.waitFor({ state: 'visible', timeout: 30000 });
    if (this.cartProductName) {
      await this.cartProductName.waitFor({ state: 'visible', timeout: 30000 });
    }

    await this.screenshot('02-cart-validation');
  }

  async validateQuantityCanChange() {
    const item = this.allowPromotionalGifts
      ? this.cartProductSku.locator("xpath=ancestor::*[.//input[@aria-label='Quantity'] and .//button[@aria-label='Remove']][1]")
      : this.page;
    const quantity = item.getByRole('textbox', { name: 'Quantity' });
    const plusButton = item.getByRole('button', { name: '+', exact: true });
    const minusButton = item.getByRole('button', { name: '-', exact: true });
    await quantity.waitFor({ state: 'visible', timeout: 30000 });
    const initial = await quantity.inputValue();
    await plusButton.click();
    await this.waitForQuantityValue(quantity, String(Number(initial) + 1));
    await minusButton.click();
    await this.waitForQuantityValue(quantity, initial);
  }

  async waitForQuantityValue(quantity, expected, timeout = 30000) {
    const deadline = Date.now() + timeout;
    let actual = await quantity.inputValue();
    while (actual !== expected && Date.now() < deadline) {
      await this.page.waitForTimeout(200);
      actual = await quantity.inputValue();
    }
    if (actual !== expected) {
      throw new Error(`Cart quantity was ${actual}; expected ${expected}.`);
    }
  }

  async validateOrderSummary() {
    await this.orderSummaryTitle.waitFor({
      state: 'visible',
      timeout: 30000
    });

    if (this.summaryProductPattern) {
      await expect(this.orderSummaryTitle.locator('..')).toContainText(this.summaryProductPattern, { timeout: 30000 });
    } else {
      await this.subtotalLabel.waitFor({ state: 'visible', timeout: 30000 });
    }

    await this.totalTitle.waitFor({
      state: 'visible',
      timeout: 30000
    });

    const subtotalContainer = this.summaryProductPattern ? this.orderSummaryTitle.locator('..') : this.subtotalLabel.locator('..');
    const totalContainer = this.totalTitle.locator('..');

    const subtotalText = await subtotalContainer.textContent();
    const totalText = await totalContainer.textContent();

    const subtotal = subtotalText?.match(this.currencyPattern)?.[0];
    const total = totalText?.match(this.currencyPattern)?.[0];

    await this.screenshot('cart-order-summary');

    return {
      subtotal,
      total
    };
  }

  async validateCheckoutButton() {
    await this.continueButton.waitFor({
      state: 'visible',
      timeout: 30000
    });

    await this.continueButton.scrollIntoViewIfNeeded();

    await this.screenshot('cart-checkout-button');
  }

  async clickCheckoutAndResolveInterceptors({ registered = false, recoverMxCart = true } = {}) {
    await this.continueButton.waitFor({ state: 'visible', timeout: 30000 });
    await this.continueButton.scrollIntoViewIfNeeded();

    const reminder = this.page.locator('[class*="ins-custom-cart-reminder-container"]').filter({ visible: true });
    const cartTargetForReminder = new URL(this.cartUrl);
    const nativeClReminder = registered && cartTargetForReminder.protocol === 'https:' &&
      ['stg.shop.samsung.com', 'stg2.shop.samsung.com'].includes(cartTargetForReminder.hostname) &&
      cartTargetForReminder.pathname === '/cl/cart';
    let resumedClCheckout = false;
    const dismissReminder = async () => {
      const close = reminder.getByText(/^x$/i).filter({ visible: true }).last();
      if (!(await close.isVisible().catch(() => false))) return false;
      await close.click();
      await close.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
      return true;
    };
    const finishReminder = async () => {
      const finish = reminder.getByText(/^Finalizar compra$/i).filter({ visible: true }).last();
      if (!(await finish.isVisible().catch(() => false))) return false;
      if (nativeClReminder) {
        // The reminder link can leave registered CL on its cart. Close that
        // overlay and resume the native checkout once, before any payment.
        if (!(await dismissReminder())) return false;
        const current = new URL(this.page.url());
        if (!resumedClCheckout && current.origin === cartTargetForReminder.origin &&
            current.pathname === cartTargetForReminder.pathname && await this.continueButton.isVisible()) {
          resumedClCheckout = true;
          await this.continueButton.click({ timeout: 10000 });
        }
        return true;
      }
      await finish.click();
      return true;
    };

    for (let attempt = 0; attempt < 3; attempt++) {
      if (!(await dismissReminder())) break;
    }
    await this.screenshot('02-before-cart-continue');
    await this.continueButton.click({ timeout: 10000 }).catch(async (error) => {
      if (!(await finishReminder()) && !(await dismissReminder())) throw error;
    });

    // Insider/cart-reminder may appear *after* the primary Continue click.
    // Resolve it immediately instead of burning 45-60s waiting for a page that
    // cannot appear while the modal is still blocking checkout.
    await this.page.waitForTimeout(500);
    await finishReminder();

    // CL displays a different exit-intent card after Continue. It is not the
    // Insider reminder above and can leave checkout on /cl/cart until closed.
    if (new URL(this.cartUrl).pathname === '/cl/cart') {
      const offer = this.page.getByText(/Espera antes de comprar/i).filter({ visible: true }).first();
      if (await offer.isVisible().catch(() => false)) {
        const close = offer.locator('xpath=ancestor::*[.//button][1]').getByRole('button').last();
        await close.click({ timeout: 10000 });
        await offer.waitFor({ state: 'hidden', timeout: 10000 });
        if (/\/cl\/cart(?:\?|$)/i.test(this.page.url())) await this.continueButton.click({ timeout: 10000 });
      }
    }

    const guestEmail = this.page.getByPlaceholder(this.guestEmailPattern).filter({ visible: true });
    const checkoutTarget = (url) =>
      /\/checkout\/one(?:\?|$)|CHECKOUT_STEP_CONTACT_INFO|\/guestlogin\/checkout/i.test(url.href);

    // PE registered checkout has a bounded reload-and-retry path below when
    // the cart remains unchanged. Do not spend the full guest-flow wait budget
    // polling the same cart before taking that recovery path.
    const peRegisteredCheckout = registered && new URL(this.cartUrl).pathname === '/pe/cart';
    const deadline = Date.now() + (peRegisteredCheckout ? 10000 : 30000);
    while (Date.now() < deadline) {
      if (checkoutTarget(new URL(this.page.url()))) break;
      if (await guestEmail.first().isVisible().catch(() => false)) break;
      if (await finishReminder()) {
        await this.page.waitForTimeout(250);
        continue;
      }
      await this.page.waitForTimeout(250);
    }

    const cartTarget = new URL(this.cartUrl);
    const current = new URL(this.page.url());
    if (recoverMxCart && cartTarget.pathname === '/mx/cart' &&
        current.origin === cartTarget.origin && current.pathname === cartTarget.pathname) {
      // MX S2 can leave the first checkout click on an otherwise healthy
      // cart. Reload once and use the same interceptor handling on retry.
      // Retry only from the cart, preserving the registered/guest mode.
      console.log(`[mx-checkout] ${registered ? 'Registered' : 'Guest'} checkout remained on cart; reloading once before retrying.`);
      await require('../utils/mxCartCheckoutRecovery.cjs').reloadMxCartForCheckout(this.page, this.cartUrl);
      return this.clickCheckoutAndResolveInterceptors({ registered, recoverMxCart: false });
    }

    if (registered) {
      if (/\/pe\/cart(?:\?|$)/i.test(this.page.url()) && new URL(this.cartUrl).pathname === '/pe/cart') {
        await this.page.reload({ waitUntil: 'domcontentloaded' });
        await this.continueButton.waitFor({ state: 'visible', timeout: 30000 });
        await this.continueButton.click();
        await expect(this.page).toHaveURL(/\/pe\/checkout\/one(?:\?|$)/i, { timeout: 30000 });
      }
      if (/\/cl\/cart(?:\?|$)/i.test(this.page.url()) && new URL(this.cartUrl).pathname === '/cl/cart') {
        await this.page.reload({ waitUntil: 'domcontentloaded' });
        await this.continueButton.waitFor({ state: 'visible', timeout: 30000 });
        await this.continueButton.click();
        await expect(this.page).toHaveURL(/\/cl\/checkout\/one(?:\?|$)/i, { timeout: 30000 });
      }
      if (/\/guestlogin\/checkout/i.test(this.page.url()) || await guestEmail.first().isVisible().catch(() => false)) {
        throw new Error('Registered checkout redirected to guest login; the Samsung Account session was not accepted.');
      }
      if (!/\/checkout\/one(?:\?|$)/i.test(this.page.url())) {
        throw new Error(`Registered checkout did not reach checkout. URL=${this.page.url()}`);
      }
      return;
    }

    if (!(await guestEmail.first().isVisible().catch(() => false)) && new URL(this.cartUrl).pathname === '/pe/cart') {
      if (/\/pe\/guestlogin\/checkout/i.test(this.page.url())) {
        await this.page.reload({ waitUntil: 'domcontentloaded' });
      } else if (/\/pe\/cart(?:\?|$)/i.test(this.page.url())) {
        await this.page.reload({ waitUntil: 'domcontentloaded' });
        await this.continueButton.waitFor({ state: 'visible', timeout: 30000 });
        await this.continueButton.click();
      }
      await guestEmail.first().waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
    }
    if (!(await guestEmail.first().isVisible().catch(() => false)) &&
        new URL(this.cartUrl).pathname === '/cl/cart' &&
        /\/cl\/cart(?:\?|$)/i.test(this.page.url())) {
      await this.page.reload({ waitUntil: 'domcontentloaded' });
      await this.continueButton.waitFor({ state: 'visible', timeout: 30000 });
      await this.continueButton.click();
      await guestEmail.first().waitFor({ state: 'visible', timeout: 30000 }).catch(() => {});
    }
    if (['/cl/cart', '/mx/cart', '/co/cart'].includes(new URL(this.cartUrl).pathname) &&
        new URL(this.page.url()).origin === new URL(this.cartUrl).origin &&
        new URL(this.page.url()).pathname.replace(/\/$/, '') ===
          new URL(this.cartUrl).pathname.replace(/\/cart$/, '/guestlogin/checkout')) {
      // Angular changes the route before mounting the email/login form. The
      // checkout click has already succeeded: wait for its UI, never replay it.
      await guestEmail.first().waitFor({ state: 'visible', timeout: 30000 });
    }
    if (!(await guestEmail.first().isVisible().catch(() => false))) {
      throw new Error(`Guest checkout did not reach the email/login surface. URL=${this.page.url()}`);
    }
    await this.screenshot('03-guest-login-page');
  }

  async proceedToCheckout() {
    await this.clickCheckoutAndResolveInterceptors({ registered: false });
  }

  async proceedToAuthenticatedCheckout() {
    await this.clickCheckoutAndResolveInterceptors({ registered: true });
  }

  async validateCartFooter() {

    const footer = this.page.getByRole("contentinfo");

    await footer.scrollIntoViewIfNeeded();

    await footer.waitFor({

      state: "visible",

      timeout: 30000,

    });

    const tienda = footer.getByRole("heading", {

      name: "Tienda",

    });

    const productos = footer.getByRole("heading", {

      name: "Productos",

    });

    const soporte = footer.getByRole("heading", {

      name: "Soporte",

    });

    const cuenta = footer.getByRole("heading", {

      name: this.footerAccountPattern,

    });

    const privacidad = footer.getByText("Privacidad", {
     exact: true,
   });

    await tienda.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await productos.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await soporte.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await cuenta.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await privacidad.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await this.screenshot("cart-footer");

  }

  getAdditionalServicesButton() {
    return this.page
      .getByRole("main")
      .getByRole("button", {
        name: "Añadir Servicios Adicionales",
        exact: true,
      });
  }


  async validateExternalServicesVisible() {
   const main = this.page.getByRole("main");
   const addServiceButton = this.getAdditionalServicesButton();
   const samsungCare = main.getByText("Samsung Care+", {
     exact: true,
   });
   await addServiceButton.waitFor({
     state: "visible",
     timeout: 30000,
   });
   await samsungCare.waitFor({
     state: "visible",
     timeout: 30000,
   });
   await this.screenshot("cart-external-service-visible");
 }

  async inspectAddedServicesAndRecommendedProducts() {
    const main = this.page.getByRole("main");
    const additionalServicesButton = main
      .locator('button[data-an-la="add service:samsung care"]')
      .filter({ hasText: "Servicios Adicionales" });

    await additionalServicesButton.waitFor({
      state: "visible",
      timeout: 30000,
    });

    const recommendationSection = main.getByText(
      /Productos recomendados|Recomendados para ti|También te puede gustar/i
    );
    const recommendationVisible = await recommendationSection
      .first()
      .isVisible()
      .catch(() => false);

    await this.screenshot(
      recommendationVisible
        ? "cart-added-services-and-recommendations"
        : "cart-added-services-without-recommendations"
    );

    return { additionalServicesVisible: true, recommendationVisible };
  }


  async validateSamsungCareButton() {
    const addServiceButton = this.getAdditionalServicesButton();

    await addServiceButton.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await addServiceButton.click();

    const servicesHeading = this.page.getByRole("heading", {

      name: "Servicios Adicionales",

      level: 1,

    });

    await servicesHeading.waitFor({

      state: "visible",

      timeout: 30000,

    });

    const cancelButton = this.page.getByRole("button", {

      name: "Cancelar",

      exact: true,

    });

    await cancelButton.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await this.screenshot("cart-samsung-care-modal");

    await cancelButton.click();

    await servicesHeading.waitFor({

      state: "hidden",

      timeout: 30000,

    });

  }



 async validateSamsungCareJourney() {
   const addServiceButton = this.getAdditionalServicesButton();
   await addServiceButton.waitFor({
     state: "visible",
     timeout: 30000,
   });
   await addServiceButton.click();
   const servicesHeading = this.page.getByRole("heading", {
     name: "Servicios Adicionales",
     level: 1,
   });
   await servicesHeading.waitFor({
     state: "visible",
     timeout: 30000,
   });
   const serviceOptions = this.page.getByRole("radio", {
     name: /Select AI - Programa de Subscripción y Mantenimiento/i,
   });
   const optionCount = await serviceOptions.count();
   if (optionCount < 1) {
     throw new Error("No Select AI service options were found.");
   }
   const termsHeading = this.page.getByRole("heading", {
     name: "Términos y condiciones de los Servicios Adicionales",
     level: 4,
   });
   await termsHeading.waitFor({
     state: "visible",
     timeout: 30000,
   });
   const termsCheckbox = this.page.getByRole("checkbox", {
     name: /He leído y acepto los términos y condiciones de Select AI/i,
   });
   await termsCheckbox.waitFor({
     state: "visible",
     timeout: 30000,
   });
   if (await termsCheckbox.isChecked()) {
     throw new Error("Terms checkbox should not be selected by default.");
   }
   const addToCartButton = this.page.getByRole("button", {
     name: "Agregar al carrito",
     exact: true,
   });
   await addToCartButton.waitFor({
     state: "visible",
     timeout: 30000,
   });
   if (await addToCartButton.isEnabled()) {
     throw new Error(
       "Agregar al carrito should be disabled before terms are accepted."
     );
   }
   await this.screenshot("cart-samsung-care-journey");
   const cancelButton = this.page.getByRole("button", {
     name: "Cancelar",
     exact: true,
   });
   await cancelButton.click();
   await servicesHeading.waitFor({
     state: "hidden",
     timeout: 30000,
   });
 }



  async openTradeInJourney() {

    const main = this.page.getByRole("main");

    const tradeInButton = main.getByRole("button", {

      name: "Añadir Plan Canje Galaxy",

      exact: true,

    });

    await tradeInButton.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await tradeInButton.scrollIntoViewIfNeeded();

    await tradeInButton.click();

    // Trade-in must produce an observable journey UI.

    const journey = this.page

      .getByRole("dialog")

      .filter({ visible: true });

    await journey.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await this.screenshot("cart-trade-in-journey-open");

    return journey;

  }

  async clickTradeInContinue(dialog) {
    const continueButton = dialog.getByRole("button", {
      name: "Continuar",
      exact: true,
    });

    await continueButton.waitFor({
      state: "visible",
      timeout: 30000,
    });

    const timeoutAt = Date.now() + 30000;

    while (!(await continueButton.isEnabled())) {
      if (Date.now() > timeoutAt) {
        throw new Error("Trade-in Continuar button did not become enabled.");
      }

      await this.page.waitForTimeout(250);
    }

    await continueButton.click();
  }

  async completeTradeInJourney({ modelName = "Galaxy S25", capacity = "256GB", valuation = "S/ 1,100.00" } = {}) {
    const dialog = this.page.getByRole("dialog").filter({ visible: true });

    await dialog
      .getByText("Selecciona tu equipo a reciclar", { exact: true })
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    // Category
    const smartphone = dialog.getByText("SMARTPHONE", { exact: true });
    await smartphone.waitFor({ state: "visible", timeout: 30000 });
    await smartphone.click();

    // Brand
    const samsungSelection = dialog.getByText("Samsung", {
      exact: true,
    }).first();

    await samsungSelection.waitFor({
      state: "visible",
      timeout: 30000,
    });

    // Open brand selector only if necessary.
    await samsungSelection.click();

    const samsungOption = dialog
      .locator(".trade-in_dropdown-list")
      .getByText("Samsung", { exact: true });

    if (await samsungOption.count()) {
      await samsungOption.first().click();
    }

    // Model - dropdown already expanded; click the real option text element
    const galaxyS25Option = dialog
      .locator("span.option-brand", {
        hasText: modelName,
      })
      .first();

    await galaxyS25Option.waitFor({
      state: "visible",
      timeout: 30000,
    });

    await galaxyS25Option.click();

    // Capacity is automatically populated for Galaxy S25.
    await dialog
      .getByText(capacity, { exact: true })
      .first()
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    const selectedDeviceCard = dialog
      .getByRole("heading", {
        name: `${modelName} | ${capacity}`,
        exact: true,
      })
      .locator("..");

    await selectedDeviceCard
      .getByText("Valoración estimada", { exact: true })
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    await selectedDeviceCard
      .getByText(valuation, { exact: true })
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    this.tradeInFixture = { deviceLabel: `${modelName} | ${capacity}`, valuation };
    await this.clickTradeInContinue(dialog);

    // IMEI
    await dialog
      .getByText(/Casi listo.*número de IMEI/i)
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    const imeiInput = dialog.getByRole("textbox");

    await imeiInput.waitFor({
      state: "visible",
      timeout: 30000,
    });

    await imeiInput.fill("517295184717843");

    await dialog
      .getByText(/IMEI es válido/i)
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    await this.clickTradeInContinue(dialog);

    // Device condition
    await dialog
      .getByRole("heading", {
        name: /Último paso.*buenas condiciones/i,
      })
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    const yesOptions = dialog.getByRole("radio", {
      name: "Si",
      exact: true,
    });

    await yesOptions.first().waitFor({
      state: "visible",
      timeout: 30000,
    });

    const yesCount = await yesOptions.count();

    if (yesCount !== 3) {
      throw new Error(
        `Expected exactly 3 Trade-in "Si" options, received ${yesCount}.`
      );
    }

    for (let i = 0; i < 3; i++) {
      const radio = yesOptions.nth(i);

      const mdcRadio = radio.locator("..");
      const touchTarget = mdcRadio.locator(".mat-mdc-radio-touch-target");

      await touchTarget.click();

      if (!(await radio.isChecked())) {
        throw new Error(
          `Trade-in condition radio Si ${i + 1} was not selected.`
        );
      }
    }

    await this.clickTradeInContinue(dialog);

    // Final review
    await dialog
      .getByText(
        /Entrega tu smartphone actual y recibe tu bonificación/i
      )
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    // Product/model and valuation are dynamic in PE S2. The official check is
    // the final Trade-in review itself, not a stale S25/1100 hard-coded fixture.
    await dialog.getByText(/Cargando p[aá]gina/i).waitFor({ state: 'hidden', timeout: 60000 });
    await expect.poll(async () => /S\/\s*[\d,.]+/.test(await dialog.innerText()), {
      timeout: 60000,
      message: "Trade-in final review did not expose a PEN valuation after loading.",
    }).toBe(true);

    await this.screenshot("cart-trade-in-final-review");

    const termsCheckbox = dialog.getByRole("checkbox");

    await termsCheckbox.waitFor({
      state: "visible",
      timeout: 30000,
    });

    if (!(await termsCheckbox.isChecked())) {
      await termsCheckbox.check();
    }

    const finishButton = dialog.getByRole("button", {
      name: "Finalizar",
      exact: true,
    });

    await finishButton.waitFor({
      state: "visible",
      timeout: 30000,
    });

    if (!(await finishButton.isEnabled())) {
      throw new Error(
        "Trade-in Finalizar button did not become enabled."
      );
    }

    await finishButton.click();

    await dialog.waitFor({
      state: "hidden",
      timeout: 30000,
    });

    await this.screenshot("cart-trade-in-added");
  }

  async validateTradeInAdded() {
    const fixture = this.tradeInFixture || { deviceLabel: "Galaxy S25 | 256GB", valuation: "S/ 1,100.00" };
    const main = this.page.getByRole("main");

    const tradeInBlock = main
      .getByRole("heading", {
        name: /Plan Canje Galaxy/i,
      })
      .first()
      .locator("..");

    await tradeInBlock
      .getByText(fixture.deviceLabel, { exact: true })
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    await tradeInBlock
      .getByText(`-${fixture.valuation}`, { exact: true })
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    await tradeInBlock
      .getByText(/Se aplicó correctamente el Plan Canje Galaxy/i)
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    await this.screenshot("cart-trade-in-confirmed");
  }

  async validateTradeInSummaryAmount() {
    const fixture = this.tradeInFixture || { deviceLabel: "Galaxy S25 | 256GB", valuation: "S/ 1,100.00" };
    const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const main = this.page.getByRole("main");

    await main
      .getByText(
        new RegExp(`El valor estimado de tu ${escape(fixture.deviceLabel)} es de hasta ${escape(fixture.valuation)}`, "i")
      )
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    await main
      .getByText(`- ${fixture.valuation}`, {
        exact: true,
      })
      .waitFor({
        state: "visible",
        timeout: 30000,
      });

    await this.screenshot("cart-trade-in-summary");
  }

  async addFunctionalAdditionalService({ acceptTerms = true, submit = true } = {}) {

    const main = this.page.getByRole("main");

    const addServiceButton = main.locator(
     'button[data-an-la="add service:samsung care"]'
   ).filter({ hasText: "Servicios Adicionales" });
    await addServiceButton.waitFor({

      state: "visible",

      timeout: 30000,

    });

    await addServiceButton.click();

    const dialog = this.page.getByRole("dialog").filter({ visible: true });

    const servicesHeading = dialog.getByRole("heading", {

      name: "Servicios Adicionales",

      level: 1,

    });

    await servicesHeading.waitFor({

      state: "visible",

      timeout: 30000,

    });

    const serviceOption = dialog.getByRole("radio", {

      name: /SC\+.*Mantenimiento preventivo.*French Door.*2 años/i,

    });

    await serviceOption.waitFor({

      state: "visible",

      timeout: 30000,

    });

    if (!(await serviceOption.isChecked())) {

      await serviceOption.check();

    }

    const termsCheckbox = dialog.getByRole("checkbox");

    await termsCheckbox.waitFor({

      state: "visible",

      timeout: 30000,

    });

    const addToCartButton = dialog.getByRole("button", {

      name: "Agregar al carrito",

      exact: true,

    });

    await addToCartButton.waitFor({

      state: "visible",

      timeout: 30000,

    });

    if (await addToCartButton.isEnabled()) {

      throw new Error(

        "Agregar al carrito should be disabled before accepting the terms."

      );

    }

    if (!acceptTerms) {
      await this.screenshot("cart-functional-additional-service-modal");
      return;
    }

    await termsCheckbox.check();

    if (!(await addToCartButton.isEnabled())) {

      throw new Error(

        "Agregar al carrito did not become enabled after accepting the terms."

      );

    }

    await this.screenshot("cart-functional-additional-service-ready");

    if (!submit) {
      return;
    }

    await addToCartButton.click();

    await servicesHeading.waitFor({

      state: "hidden",

      timeout: 30000,

    });

    await this.screenshot("cart-functional-additional-service-added");

  }

  async validateAddedAdditionalService() {

    const serviceItem = this.page.getByRole("main");

    await serviceItem

      .getByText(

        /SC\+.*Mantenimiento preventivo.*French Door.*2 años/i

      )

      .first()

      .waitFor({

        state: "visible",

        timeout: 30000,

      });

    await serviceItem

      .getByText("S/ 389.00", {

        exact: true,

      })

      .first()

      .waitFor({

        state: "visible",

        timeout: 30000,

      });

    await this.screenshot("cart-additional-service-added");

  }

  async readCartTotal() {

    await this.totalTitle.waitFor({

      state: "visible",

      timeout: 30000,

    });

    const container = this.totalTitle.locator("..");

    const text = await container.innerText();

    const match = text.match(/S\/\s*([\d,.]+)/);

    if (!match) {

      throw new Error(`Cart Total value was not found. Content: ${text}`);

    }

    return Number(match[1].replace(/,/g, ""));

  }

  async validateQuantityLowerBoundary() {

    const quantityInput = this.page.getByRole("textbox", {

      name: "Quantity",

    });

    const decreaseButton = this.page.getByRole("button", {

      name: "-",

      exact: true,

    });

    const increaseButton = this.page.getByRole("button", {

      name: "+",

      exact: true,

    });

    await quantityInput.waitFor({

      state: "visible",

      timeout: 30000,

    });

    const quantity = await quantityInput.inputValue();

    if (quantity !== "1") {

      throw new Error(

        `Expected cart quantity to be 1, but received ${quantity}.`

      );

    }

    if (await decreaseButton.isEnabled()) {

      throw new Error(

        "Decrease quantity button should be disabled when quantity is 1."

      );

    }

    if (!(await increaseButton.isEnabled())) {

      throw new Error(

        "Increase quantity button should remain enabled when quantity is 1."

      );

    }

    await this.screenshot("cart-quantity-lower-boundary");

  }



 async validateCartPaymentMethods() {
   const main = this.page.getByRole("main");
   const paymentHeading = main.getByRole("heading", {
     name: "Formas de pago:",
     level: 2,
   });
   await paymentHeading.waitFor({
     state: "visible",
     timeout: 30000,
   });
   const expectedPaymentImages = [
     "Visa",
     "Mastercard",
     "America Express",
     "Diners Club",
     "Pago Efectivo",
     "Cuotealo",
     "Samsung-Rewards",
   ];
   for (const name of expectedPaymentImages) {
     const paymentMethod = main.getByRole("img", {
       name,
       exact: true,
     });
     await paymentMethod.waitFor({
       state: "visible",
       timeout: 30000,
     });
   }
   const supportMessage = main.getByText(
     /Para cualquier consulta sobre su compra/i
   );
   await supportMessage.waitFor({
     state: "visible",
     timeout: 30000,
   });
   await this.screenshot("cart-payment-methods-visible");
 }


  async validateInvalidCoupon() {
   const main = this.page.getByRole("main");
   const couponInput = main.getByRole("textbox", {
     name: "Cupones",
   });
   const applyButton = main.getByRole("button", {
     name: "Aplicar",
     exact: true,
   });
   const totalHeading = main.getByRole("heading", {
     name: "Total",
     exact: true,
   });
   await couponInput.waitFor({
     state: "visible",
     timeout: 30000,
   });
   const totalContainer = totalHeading.locator("..");
   const totalBefore = await totalContainer.textContent();
   await couponInput.fill("INVALID-QA-COUPON-999");
   await applyButton.waitFor({
     state: "visible",
     timeout: 30000,
   });
   await applyButton.click();
   const processingMessage = main.getByText(
     /Espere mientras aplicamos el código de promoción/i
   );
   // O ST2 processa o cupom de forma assíncrona.
   if (await processingMessage.isVisible().catch(() => false)) {
     await processingMessage.waitFor({
       state: "hidden",
       timeout: 60000,
     });
   }
   // Aguarda o estado do Cart estabilizar novamente.
   await applyButton.waitFor({
     state: "visible",
     timeout: 30000,
   });
   const totalAfter = await totalContainer.textContent();
   if (totalBefore !== totalAfter) {
     throw new Error(
       `Cart total changed after invalid coupon. Before=${totalBefore} After=${totalAfter}`
     );
   }
   const couponValue = await couponInput.inputValue();
   if (couponValue !== "INVALID-QA-COUPON-999") {
     throw new Error(
       `Unexpected coupon state after rejection. Value=${couponValue}`
     );
   }
   await this.screenshot("cart-invalid-coupon-validation");
 }

}
