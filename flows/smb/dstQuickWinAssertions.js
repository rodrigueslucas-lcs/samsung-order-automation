import { expect } from '@playwright/test';
import presentation from './cartPresentation';

// DST-only additions. Selectors below reuse the native roles/labels in the
// existing CartPage, CheckoutPage and market checkout flows.
export function observeCart(page, market, environment) {
  let latest = null;
  const origin = `https://${environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`;
  const pathname = `/tokocommercewebservices/v2/${market.toLowerCase()}/users/current/carts/current`;
  const listener = response => {
    const url = new URL(response.url());
    if (response.request().method() !== 'GET' || url.origin !== origin || url.pathname !== pathname) return;
    latest = response.json().then(cart => {
      if (!response.ok() || !Array.isArray(cart.entries)) throw new Error('DST_CART_READBACK_INVALID');
      // Retain only the pricing contract; never attach the customer/cart DTO.
      return {
        subTotal: cart.subTotal, totalPrice: cart.totalPrice, totalTax: cart.totalTax,
        totalDiscounts: cart.totalDiscounts,
        vouchers: (cart.appliedVouchers || []).map(v => v.voucherCode || v.code),
        promotions: [...(cart.appliedOrderPromotions || []), ...(cart.appliedProductPromotions || [])]
          .map(p => {
            if (typeof p.description !== 'string' || !p.description.trim()) {
              throw new Error('DST_APPLIED_PROMOTION_DESCRIPTION_UNPROVEN');
            }
            return p.description;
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

async function priceRow(panel, label, expected) {
  if (!expected || !Number.isFinite(expected.value)) throw new Error('DST_CART_PRICE_CONTRACT_MISSING');
  const row = panel.getByText(label, { exact: true }).filter({ visible: true }).first().locator('..');
  await expect(row).toBeVisible();
  expect(amount(await row.innerText()), 'Rendered price must match native current-cart value').toBeCloseTo(expected.value, 2);
}

export async function summary(page, cart, readback, { rightSide = false, mxCart = false } = {}) {
  const heading = page.getByRole('heading', { name: /Resumen de (?:tu pedido|la orden)|^Resumen$/i })
    .filter({ visible: true }).first();
  await expect(heading).toBeVisible();
  const panel = heading.locator("xpath=ancestor::*[.//*[normalize-space()='Subtotal'] and .//*[starts-with(normalize-space(),'Total')]][1]");
  await expect(panel).toBeVisible();
  const model = await readback.read();
  await priceRow(panel, 'Subtotal', model.subTotal);
  const total = panel.getByRole('heading', { name: /^Total(?: con IVA| incluyendo IVA)?$/i }).filter({ visible: true }).first();
  await expect(total).toBeVisible();
  if (!model.totalPrice || !Number.isFinite(model.totalPrice.value)) throw new Error('DST_CART_TOTAL_CONTRACT_MISSING');
  expect(amount(await total.locator('..').innerText())).toBeCloseTo(model.totalPrice.value, 2);
  expect(model.totalPrice.value).toBeGreaterThan(0);
  for (const code of model.vouchers) {
    if (!code) throw new Error('DST_VOUCHER_CODE_MISSING');
    await expect(panel.getByText(code, { exact: false }).first(), 'Applied voucher must appear in summary').toBeVisible();
  }
  for (const description of model.promotions) {
    await expect(panel.getByText(description, { exact: false }).first(), 'Applied promotion message').toBeVisible();
  }
  if (rightSide) {
    // Checkout may keep the SKU attached but collapsed. Compare the rendered
    // delivery form's native field, rather than requiring a hidden SKU label.
    const content = /\/checkout\//.test(page.url())
      ? page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]')
        .getByRole('textbox').or(page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]').getByRole('radio'))
      : page.getByText(cart.sku, { exact: true });
    const left = await content.filter({ visible: true }).first().boundingBox();
    const right = await panel.boundingBox();
    expect(left && right && right.x > left.x, 'Summary is right of product/details').toBe(true);
  }
  if (mxCart) {
    await expect(page.getByText(/ver.*cupon|cupones disponibles|view available coupon/i).filter({ visible: true }).first()).toBeVisible();
    await priceRow(panel, /ahorro|descuento total|total savings/i, model.totalDiscounts);
    await priceRow(panel, /^IVA$/i, model.totalTax);
    await expect(panel.getByText(/Rewards/i).filter({ visible: true }).first()).toBeVisible();
    await expect(panel.getByText(/Al continuar|t[eé]rminos|privacidad|By submitting your order/i).filter({ visible: true }).first()).toBeVisible();
  }
  return { pricesMatchReadback: true, appliedVouchers: model.vouchers.length, appliedPromotions: model.promotions.length };
}

export async function invalidPeAddress(page, checkout, address) {
  await checkout.selectNewAuthenticatedAddress();
  await checkout.fillAddress(address);
  const street = page.getByRole('textbox', { name: 'line1', exact: true }).filter({ visible: true });
  await street.fill('');
  await street.blur();
  await expect(street).toHaveAttribute('aria-invalid', 'true');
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
