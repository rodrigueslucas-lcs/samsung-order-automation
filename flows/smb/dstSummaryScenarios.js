import { expect } from '@playwright/test';
import { summary, priceRow, stickyAtScrollPositions } from './dstQuickWinAssertions';
import { reachDelivery } from './dstQuickWins';
import business from '../../utils/eppBusinessAssertions.cjs';
import runtime from '../../utils/eppRuntimeData.cjs';
import CheckoutPage from '../../pages/CheckoutPage';
import { completeClRegisteredContact } from '../cl/paymentFlows';

export async function cartDetails(page, readback, market) {
  const model = await readback.read();
  if (!model.totalDiscounts || !Number.isFinite(model.totalDiscounts.value) || model.totalDiscounts.value < 0) throw new Error('DST_SAVINGS_READBACK_INVALID');
  const heading = page.getByRole('heading', { name: /Resumen de (?:tu pedido|la orden)|^Resumen$/i }).filter({ visible: true }).first();
  const panel = heading.locator('xpath=ancestor::cx-cart-totals-v2[1]');
  const savings = panel.getByText(/ahorro|descuento total|total savings/i).filter({ visible: true }).first();
  if (!(await savings.isVisible())) throw new Error('DST_SAVINGS_DATA_REQUIRED: required Savings row is absent; supply an approved eligible product or clarify the official zero-discount contract.');
  await expect(panel.getByRole('textbox', { name: /c[oó]digo|cup[oó]n/i }).or(panel.getByPlaceholder(/c[oó]digo|cup[oó]n/i)).first()).toBeVisible();
  await priceRow(panel, /ahorro|descuento total|total savings/i, model.totalDiscounts);
  if (market === 'PE') await expect(page.getByText(/ver.*cupon|cupones disponibles|view available coupon/i).filter({ visible: true }).first()).toBeVisible();
  else await expect(panel.getByText(/Rewards/i).filter({ visible: true }).first()).toBeVisible();
  await expect(panel.getByText(/By submitting your order|Al continuar|t[eé]rminos|privacidad|cantidad final de puntos/i).filter({ visible: true }).first()).toBeVisible();
}

export async function eppContact(page, config) {
  const customer = runtime.getEppContact(config);
  if (!customer || !customer.documentNumber) throw new Error('DST_EPP_APPROVED_CONTACT_DATA_REQUIRED');
  if (/CHECKOUT_STEP_DELIVERY/.test(page.url())) {
    if (config.market !== 'CL') throw new Error('DST_CONTACT_FORM_REQUIRED: no observed Edit contract for this programme.');
    const edit = page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"]').locator('a.actions__edit').filter({ hasText: /Editar/i, visible: true });
    await expect(edit).toHaveCount(1); await edit.click();
  }
  await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/);
  const field = name => page.locator(`input[name="${name}"], input[formcontrolname="${name}"]`).filter({ visible: true }).first();
  const email = field('email');
  await expect(email).toHaveValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  if (config.market === 'PE') {
    for (const name of ['firstName','lastName']) await expect(field(name)).not.toHaveValue('');
    if (!customer.documentType) throw new Error('DST_EPP_APPROVED_DOCUMENT_TYPE_REQUIRED');
    const [firstName,lastName,originalEmail] = await Promise.all(['firstName','lastName','email'].map(name=>field(name).inputValue()));
    await field('phone').fill(customer.phone); await expect(field('phone')).toHaveValue(customer.phone);
    await expect(email).toHaveValue(originalEmail);
    await new CheckoutPage(page, { storefront: config }).fillCustomerData({ ...customer, firstName, lastName });
  } else if (config.market === 'CL') {
    if (!/^\d{7,8}-[\dkK]$/.test(customer.documentNumber)) throw new Error('DST_EPP_APPROVED_RUT_REQUIRED');
    for (const [name,value] of [['firstName',customer.firstName],['lastName',customer.lastName],['phone',customer.phone],['vatNumber',customer.documentNumber]]) {
      await field(name).fill(value); await expect(field(name)).toHaveValue(value);
    }
    await completeClRegisteredContact(page, customer);
  } else throw new Error('DST_CONTACT_MARKET_NOT_REVIEWED');
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  business.assertStoreRoute(page.url(), config, /^checkout\//);
}

export async function runSummaryCase(page, cart, config, entry, readback) {
  if (entry.kind === 'cart-summary') {
    await summary(page, cart, readback, { rightSide: true });
    if (entry.market !== 'CL') await cartDetails(page, readback, entry.market);
    return;
  }
  if (entry.kind === 'promotion') {
    const model = await readback.read();
    if (!model.promotions.length) throw new Error('DST_PROMOTION_DATA_REQUIRED: approved product must have a public applied promotion message.');
  }
  if (entry.kind === 'sticky') {
    await stickyAtScrollPositions(page, cart.continueButton, 'Cart checkout');
    await reachDelivery(page, cart, entry.market);
    // MX's existing Delivery PO resolves the native, uniquely visible
    // "Continuar" control; the other markets retain their reviewed labels.
    const name = entry.market === 'MX' ? /^Continuar$/i : entry.market === 'CO' ? /Continuar con el pago/i : /Continuar al pago/i;
    const scope = entry.market === 'MX' ? page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]') : page;
    await stickyAtScrollPositions(page, scope.getByRole('button', { name }).filter({ visible: true }).first(), 'Checkout payment navigation');
    return; // Never click the Payment CTA or submit an order.
  }
  await cart.proceedToAuthenticatedCheckout();
  if (entry.store === 'EPP') await business.proveCheckout(page, config);
  else await expect(page).toHaveURL(/CHECKOUT_STEP_(CONTACT_INFO|DELIVERY)/);
  if (entry.kind === 'checkout-cta') return;
  if (entry.kind === 'contact') return eppContact(page, config);
  if (['checkout-summary','promotion'].includes(entry.kind)) return summary(page, cart, readback, { rightSide: true });
  throw new Error('DST_UNKNOWN_SUMMARY_SCENARIO');
}
