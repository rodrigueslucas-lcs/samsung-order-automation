import { expect } from '@playwright/test';
import presentation from './cartPresentation';

// DST-only additions. Selectors below reuse the native roles/labels in the
// existing CartPage, CheckoutPage and market checkout flows.
export function observeCart(page, market, environment, { site = market.toLowerCase(), rootUrl = null, includeEntries = false, acceptRequest = null } = {}) {
  if (acceptRequest !== null && typeof acceptRequest !== 'function') throw new Error('DST_CART_REQUEST_FILTER_INVALID');
  if (site !== market.toLowerCase()) {
    const root = new URL(rootUrl);
    const host = { S1: 'stg.shop.samsung.com', S2: 'stg2.shop.samsung.com' }[environment];
    if (!/^[a-z0-9_]+$/.test(site) || root.protocol !== 'https:' || root.hostname !== host || root.username || root.password ||
        root.pathname !== `/${market.toLowerCase()}/multistore/${site}/${site}/`) throw new Error('DST_CART_PROGRAMME_SCOPE_MISMATCH');
  }
  let latest = null;
  const origin = `https://${environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`;
  const pathname = `/tokocommercewebservices/v2/${site}/users/current/carts/current`;
  const listener = response => {
    const url = new URL(response.url());
    if (response.request().method() !== 'GET' || url.origin !== origin || url.pathname !== pathname) return;
    if (acceptRequest && !acceptRequest(response.request())) return;
    const payload = includeEntries ? (async () => {
      if (response.status() !== 200) throw new Error('DST_CART_READBACK_INVALID');
      try { return await response.json(); }
      catch (error) {
        // Chromium can evict this exact successful GET's debugger body during
        // cart document replacement. Read the same native request once; never
        // recover HTTP errors, malformed JSON, another route or any mutation.
        if (!/Network\.getResponseBody[^\n]*No resource with given identifier found/.test(String(error?.message))) throw error;
        const recovered = await page.context().request.fetch(response.request(), { method: 'GET', maxRedirects: 0, timeout: 30000, failOnStatusCode: false });
        if (recovered.status() !== 200) throw new Error('DST_CART_READBACK_INVALID');
        return recovered.json();
      }
    })() : response.json();
    latest = payload.then(cart => {
      if (!response.ok() || !Array.isArray(cart.entries)) throw new Error('DST_CART_READBACK_INVALID');
      // Retain only the pricing contract; never attach the customer/cart DTO.
      return {
        subTotal: cart.subTotal, totalPrice: cart.totalPrice, totalTax: cart.totalTax,
        ...(includeEntries ? { entries: cart.entries.map(entry => ({ entryNumber: entry.entryNumber, product: { code: entry.product?.code }, quantity: entry.quantity, giveAway: entry.giveAway, basePrice: entry.basePrice, totalPrice: entry.totalPrice })) } : {}),
        totalDiscounts: cart.totalDiscounts,
        vouchers: (cart.appliedVouchers || []).map(v => v.voucherCode || v.code),
        // The captured PE DTO exposes promotion.firedMessages, including an
        // empty array for applied rules with no public message. A rule code is
        // not UI copy and must not be invented as an expected description.
        promotions: [...(cart.appliedOrderPromotions || []), ...(cart.appliedProductPromotions || [])]
          .flatMap(p => {
            if (typeof p.description === 'string' && p.description.trim()) return [p.description];
            if (!Array.isArray(p.promotion?.firedMessages) || p.promotion.firedMessages.some(m => typeof m !== 'string')) {
              throw new Error('DST_PROMOTION_MESSAGES_CONTRACT_UNPROVEN');
            }
            return p.promotion.firedMessages.filter(m => m.trim());
          }),
      };
    });
    // Preserve the rejection for read(), without an unhandled event rejection.
    latest.catch(() => {});
  };
  page.on('response', listener);
  return {
    async read() {
      await expect.poll(() => latest !== null, { message: 'Native current-cart pricing readback', timeout: 30000 }).toBe(true);
      return latest;
    },
    stop() { page.off('response', listener); },
  };
}

function amount(text) {
  const match = String(text).match(/(?:\$|S\/)\s*([\d.,]+)/);
  if (!match) throw new Error('DST_SUMMARY_PRICE_NOT_RENDERED');
  const raw = match[1];
  // CL uses integral pesos; PE/MX/CO also expose a decimal currency format.
  const decimal = /[.,]\d{2}$/.test(raw);
  const digits = raw.replace(/[.,]/g, '');
  return Number(digits) / (decimal ? 100 : 1);
}

export async function priceRow(panel, label, expected) {
  if (!expected || !Number.isFinite(expected.value)) throw new Error('DST_CART_PRICE_CONTRACT_MISSING');
  const row = panel.getByText(label, { exact: true }).filter({ visible: true }).first()
    .locator("xpath=ancestor::*[contains(concat(' ',normalize-space(@class),' '),' cx-summary-row ')][1]");
  await expect(row).toBeVisible();
  const value = row.locator('.cx-summary-amount');
  await expect(value).toHaveCount(1);
  await expect.poll(async () => amount(await value.innerText()), { message: 'Rendered price must match native current-cart value' }).toBeCloseTo(expected.value, 2);
}

export function readMxIva(text) {
  // IVA can be a text node in the totals component rather than its own row.
  // Require a single labelled value. "Total con IVA" is a different amount.
  const rows = [...text.matchAll(/^[ \t]*IVA\s+(\$\s*(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})[ \t]*$/gim)];
  if (rows.length !== 1) throw Error('DST_MX_IVA_LABEL_OR_AMOUNT_MISSING');
  return amount(rows[0][1]);
}

export async function summary(page, cart, readback, { rightSide = false, mxCart = false } = {}) {
  const heading = page.getByRole('heading', { name: /Resumen de (?:tu pedido|la orden)|^Resumen$/i })
    .filter({ visible: true }).first();
  await expect(heading).toBeVisible();
  // Captured native component, shared by these four snapshots. In CO the
  // subtotal row is labelled "23 productos", not "Subtotal".
  const panel = heading.locator('xpath=ancestor::cx-cart-totals-v2[1]');
  await expect(panel).toBeVisible();
  const model = await readback.read();
  const market = new URL(page.url()).pathname.split('/')[1];
  if (!model.subTotal || !model.totalDiscounts || !Number.isFinite(model.subTotal.value) || !Number.isFinite(model.totalDiscounts.value)) {
    throw new Error('DST_CART_SUBTOTAL_CONTRACT_MISSING');
  }
  // CL/PE captured summaries show gross Subtotal and a separate discount;
  // cart.subTotal is already net. MX/CO captured zero-discount values coincide.
  const gross = { value: model.subTotal.value + model.totalDiscounts.value };
  await priceRow(panel, market === 'co' ? /^\s*\d+\s+productos?\s*$/i : 'Subtotal', gross);
  if (model.totalDiscounts.value > 0) await priceRow(panel, /ahorro|descuento total|total savings/i, model.totalDiscounts);
  const total = panel.getByRole('heading', { name: /^Total(?: con IVA| incluyendo IVA)?$/i }).filter({ visible: true }).first();
  await expect(total).toBeVisible();
  if (!model.totalPrice || !Number.isFinite(model.totalPrice.value)) throw new Error('DST_CART_TOTAL_CONTRACT_MISSING');
  const totalValue = total.locator('..').locator('.summary-total__amount');
  await expect(totalValue).toHaveCount(1);
  await expect.poll(async () => amount(await totalValue.innerText())).toBeCloseTo(model.totalPrice.value, 2);
  expect(model.totalPrice.value).toBeGreaterThan(0);
  for (const code of model.vouchers) {
    if (!code) throw new Error('DST_VOUCHER_CODE_MISSING');
    await expect(panel.getByText(code, { exact: false }).first(), 'Applied voucher must appear in summary').toBeVisible();
  }
  for (const description of model.promotions) {
    const rendered = await page.evaluate(html => new DOMParser().parseFromString(html, 'text/html').body.textContent.trim(), description);
    expect(rendered.length, 'Public promotion message cannot be empty').toBeGreaterThan(0);
    await expect(panel.getByText(rendered, { exact: false }).first(), 'Applied promotion message').toBeVisible();
  }
  if (rightSide) {
    // A saved Delivery can contain no visible textbox/radio. The captured
    // checkout-steps accordion still identifies the actual left column.
    const content = /\/checkout\//.test(page.url())
      ? page.locator('mat-accordion.checkout-steps')
      : page.getByText(cart.sku, { exact: true });
    const left = await content.filter({ visible: true }).first().boundingBox();
    const right = await panel.boundingBox();
    expect(left && right && right.x >= left.x + left.width - 1, 'Summary is right of product/details without overlap').toBe(true);
  }
  if (mxCart) {
    if (model.totalDiscounts.value === 0) throw Object.assign(new Error('DST_DATA_REQUIRED: SAM-24973 requires a Savings row; captured MX zero-discount cart omits it. Supply approved discount data; assertion is not skipped.'), { code: 'DST_DATA_REQUIRED' });
    await priceRow(panel, /ahorro|descuento total|total savings/i, model.totalDiscounts);
    expect(model.totalTax?.currencyIso).toBe('MXN');
    expect(Number.isFinite(model.totalTax.value)).toBe(true);
    await expect.poll(async () => readMxIva(await panel.innerText())).toBeCloseTo(model.totalTax.value, 2);
    await expect(panel.getByText(/Rewards/i).filter({ visible: true }).first()).toBeVisible();
    const main = page.getByRole('main');
    const notice = main.getByText(/^Al finalizar este pedido, aceptas los/i).filter({ visible: true });
    await expect(notice.getByRole('link', { name: /T[eé]rminos y Condiciones/i })).toBeVisible();
    await expect(notice.getByRole('link', { name: /Pol[ií]tica de privacidad/i })).toBeVisible();
    const name = /^(?:Ver (?:los )?cupones(?: disponibles)?|Cupones disponibles|View available coupons?)$/i;
    await expect(main.getByRole('link', { name }).or(main.getByRole('button', { name }))
      .filter({ visible: true }), 'Available coupons control in cart').toBeVisible();
  }
  return { pricesMatchReadback: true, appliedVouchers: model.vouchers.length, appliedPromotions: model.promotions.length };
}

export async function invalidPeAddress(page, checkout, address) {
  await checkout.selectNewAuthenticatedAddress();
  await checkout.fillAddress(address);
  const street = page.getByRole('textbox', { name: 'line1', exact: true }).filter({ visible: true });
  await street.fill('');
  await street.blur();
  // Captured PE renders a field-specific mat-error and native required
  // invalidity while omitting aria-invalid. The official result is the error,
  // not a particular accessibility attribute implementation.
  await expect.poll(() => street.evaluate(input => input.validity.valid), { message: 'The empty required address must actually be invalid' }).toBe(false);
  const descriptions = (await street.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  if (!descriptions.length) throw new Error('DST_ADDRESS_ERROR_ASSOCIATION_MISSING');
  let errors = 0;
  for (const id of descriptions) {
    const error = page.locator(`[id=${JSON.stringify(id)}]`);
    if (await error.isVisible() && /error/i.test(await error.evaluate(e => e.tagName + ' ' + e.className))) {
      expect((await error.innerText()).trim().length).toBeGreaterThan(0);
      errors++;
    }
  }
  expect(errors, 'An error belonging to the invalid street, not an unrelated page error').toBeGreaterThan(0);
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
}

export async function stickyAtScrollPositions(page, control, label) {
  await control.scrollIntoViewIfNeeded();
  await presentation.validateStickyControl(control, label);
  await page.evaluate(() => window.scrollTo(0, 0));
  await presentation.validateStickyControl(control, label);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  await presentation.validateStickyControl(control, label);
}
