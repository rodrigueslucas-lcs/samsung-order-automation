import { expect } from '@playwright/test';
import contracts from '../../utils/dstAddressContracts.cjs';
import runtime from '../../utils/eppRuntimeData.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';
import { reachDelivery } from './dstQuickWins';
import { eppContact } from './dstSummaryScenarios';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import CheckoutPage from '../../pages/CheckoutPage';
import { enterMxUnsavedShipping } from './dstMxAddresses';
import { peAddressFixtures, keepPeAddressUnsaved } from './dstPeAddresses';
import { clShippingFixture, enterClShipping } from './dstClAddresses';
import { enterCoShippingBilling } from './dstCoAddresses';
import { continueMxDeliveryToPaymentWithRecovery } from '../../tests/markets/mx/dst/base-store/mxFlows';
import { continueClRegisteredDeliveryToPayment } from '../cl/paymentFlows';
import { selectClEppReceipt } from '../eppClCheckout';
import { acceptPeEppTerms } from '../eppPeCheckout';
import coTransition from '../co/deliveryTransition.cjs';
import coEpp from '../co/eppCheckout.cjs';
import reminder from '../co/notificationReminder.cjs';

const delivery = page => page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');

export async function openDstDelivery(page, cart, config, entry) {
  contracts.addressScope(config, entry);
  if (entry.store === 'BASE_STORE') await reachDelivery(page, cart, entry.market);
  else {
    await cart.proceedToAuthenticatedCheckout();
    if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) {
      if (['PE','CL'].includes(entry.market)) await eppContact(page, config);
      else {
        const contact = runtime.getEppContact(config);
        if (!contact) throw Error('DST_APPROVED_PROGRAMME_CONTACT_REQUIRED');
        await business.waitForEppContactEmail(page, config);
        await business.completeContact(page, config, contact);
      }
    }
    business.assertStoreRoute(page.url(), config, /^checkout\//);
  }
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
}

export async function selectDstSavedAddress(page, reads) {
  const scope = delivery(page);
  const mode = scope.locator('input[name="addressOptionShipping"][value="SAVED_ADDRESS"]');
  const label = mode.locator('xpath=ancestor::mat-radio-button[1]').getByText(/Mis direcciones|Direcci[oó]n guardada|Saved address/i);
  await expect(label).toBeVisible({ timeout: 30000 });
  await expect(mode).toHaveCount(1);
  if (!await mode.isChecked()) await label.click();
  await expect(mode).toBeChecked();
  // Native component hierarchy is present in PE/CO/CL traces. Scope to the
  // Shipping list so Billing, mode and delivery-slot radios cannot match.
  const list = scope.locator('app-customer-address-v2 app-address-list-v2');
  await expect(list).toBeVisible({ timeout: 30000 });
  const selected = list.getByRole('radio', { checked: true });
  await expect(selected).toHaveCount(1);
  const card = selected.locator('xpath=ancestor::mat-radio-button[1]');
  const text = contracts.normalized(await card.innerText());
  const rows = contracts.addresses(await reads.read('addresses'));
  // The observed PE native radio value is the authenticated address ID. Two
  // saved records can legitimately share a street; never guess between them.
  const value = await selected.getAttribute('value');
  const hasNativeId = value && !['on','[object Object]'].includes(value);
  const candidates = hasNativeId ? rows.filter(row => row.id === value) : rows;
  if (hasNativeId && candidates.length !== 1) throw Error('DST_SELECTED_SAVED_ADDRESS_ID_UNPROVEN');
  const matches = candidates.filter(row => typeof row.line1 === 'string' && contracts.normalized(row.line1) && contracts.addressParts(row).every(part => text.includes(part)));
  if (matches.length !== 1) throw Error('DST_SELECTED_SAVED_ADDRESS_AMBIGUOUS');
  await card.click(); // A real native selection, never a backend address write.
  await expect(selected).toBeChecked();
  return matches[0];
}

export async function continueCoDstPayment(page, config, entry, { preserveBilling = false } = {}) {
  const scope = delivery(page);
  if (entry.store === 'EPP') {
    await coEpp.selectCoEppStandardDelivery(page, config);
    if (!preserveBilling) await coEpp.ensureCoEppBilling(page);
    const marketing = page.locator('input[name="marketingOptIn"]');
    const required = await marketing.count() && await marketing.getAttribute('required') !== null && !await marketing.isChecked();
    if (required && process.env.CO_EPP_ALLOW_PRIMARY_MARKETING !== '1') throw Error('DST_CO_EPP_CONSENT_REQUIRED');
    for (const name of ['termsAndCondition','privacyPolicy','termsAndConditionDeliveryInstallation']) {
      const box = scope.locator(`input[name="${name}"]`);
      if (await box.count()) { if (!await box.isChecked()) await box.check(); await expect(box).toBeChecked(); }
    }
    if (required) { await marketing.check(); await expect(marketing).toBeChecked(); }
    await page.getByRole('button', { name: 'Continuar con el pago', exact: true }).click();
  } else {
    for (const name of ['termsAndCondition','termsAndCondition2']) {
      const box = scope.locator(`input[name="${name}"]`);
      await reminder.dismissCoNotificationReminder(page); await box.check(); await expect(box).toBeChecked();
    }
    await coTransition.advanceCoDeliveryToPayment(page, scope, scope.getByRole('button', { name: /Continuar con el pago/i }), {
      click: async (target, control) => { await reminder.dismissCoNotificationReminder(target); await control.click(); },
    });
  }
}

export async function continueDstPayment(page, config, entry, { fresh = false, invoice = false, expectedDestination } = {}) {
  if (entry.market === 'MX') {
    const checkout = new MxCheckoutPage(page, entry.store === 'EPP' ? { storefront: config } : undefined);
    if (expectedDestination && !/^\d{5}$/.test(String(expectedDestination.postalCode || ''))) throw Error('MX_SAVED_ADDRESS_POSTAL_CODE_UNPROVEN');
    if (expectedDestination && !invoice) await checkout.selectNoInvoice();
    await continueMxDeliveryToPaymentWithRecovery(page, checkout, expectedDestination ? { postalCode: String(expectedDestination.postalCode) } : undefined);
  } else if (entry.market === 'PE') {
    const checkout = new CheckoutPage(page, entry.store === 'EPP' ? { storefront: config } : undefined);
    await checkout.selectShippingMethod();
    if (entry.store === 'EPP') await acceptPeEppTerms(page); else await checkout.acceptTerms();
    await checkout.continueToPayment();
  } else if (entry.market === 'CL') {
    if (entry.store === 'EPP' && !invoice) await selectClEppReceipt(delivery(page));
    await continueClRegisteredDeliveryToPayment(page, { addressReady: fresh || invoice, receipt: invoice ? 'FACTURA' : 'BOLETA', ...(entry.store === 'EPP' ? { storefront: config } : {}) });
  } else await continueCoDstPayment(page, config, entry, { preserveBilling: invoice });
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  if (entry.store === 'EPP') business.assertStoreRoute(page.url(), config, /^checkout\//);
}

export function dstShippingFixture(config, entry) {
  if (entry.market === 'MX') return entry.store === 'EPP' ? runtime.getEppRuntimeData(config)?.delivery : { postalCode: '01000', street: 'Avenida Revolucion', exteriorNumber: '1000' };
  if (entry.market === 'PE') return peAddressFixtures(config, entry.store).shipping;
  if (entry.market === 'CL') return clShippingFixture(config, entry.store);
  return { street: 'Carrera 7', number: '113-43' }; // Existing CO QST fixture.
}
export function fixtureParts(fixture) {
  const parts = [fixture?.street, fixture?.number || fixture?.exteriorNumber];
  if (parts.some(value => typeof value !== 'string' || !value.trim())) throw Error('DST_APPROVED_DISTINCT_SHIPPING_FIXTURE_REQUIRED');
  return parts.map(contracts.normalized);
}
export function hasFixture(address, fixture) {
  const text = contracts.normalized([address?.line1, address?.line2, address?.formattedAddress].filter(Boolean).join(' '));
  return fixtureParts(fixture).every(part => text.includes(part));
}

export async function enterDstUnsavedShipping(page, config, entry, fixture) {
  if (entry.market === 'MX') await enterMxUnsavedShipping(page, new MxCheckoutPage(page, entry.store === 'EPP' ? { storefront: config } : undefined), fixture);
  else if (entry.market === 'PE') {
    const checkout = new CheckoutPage(page, entry.store === 'EPP' ? { storefront: config } : undefined);
    await checkout.selectNewAuthenticatedAddress(); await keepPeAddressUnsaved(page);
    await checkout.fillAddress(fixture); await checkout.validateAddressValues(fixture);
  } else if (entry.market === 'CL') await enterClShipping(page, delivery(page), fixture);
  else await enterCoShippingBilling(page, delivery(page));
}

export async function editDstDelivery(page, config, entry) {
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  const edit = delivery(page).locator('.delivery-item-actions a.actions__edit').filter({ hasText: /Editar|Edit/i, visible: true });
  await expect(edit).toHaveCount(1);
  await edit.click();
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  if (entry.store === 'EPP') business.assertStoreRoute(page.url(), config, /^checkout\//);
}
export async function proveDstDestination(page, reads, expected) {
  const cart = await reads.read('cart');
  contracts.verifyCartDestination(cart, expected);
  const summary = delivery(page);
  await expect(summary).toBeVisible();
  const text = contracts.normalized(await summary.innerText());
  if (!contracts.addressParts(expected).every(part => text.includes(part))) throw Error('DST_COLLAPSED_ADDRESS_SUMMARY_MISMATCH');
  return cart.deliveryAddress;
}

// Suite-neutral completion from an already prepared Delivery page. No cart
// preparation, profile write, payment submission or reporting ownership here.
export async function completeSavedAddressCheckout(page, config, entry, reads, adapters = {}) {
  const ops = { selectDstSavedAddress, continueDstPayment, proveDstDestination, ...adapters };
  const saved = await ops.selectDstSavedAddress(page, reads);
  await ops.continueDstPayment(page, config, entry, { expectedDestination: saved });
  await ops.proveDstDestination(page, reads, saved);
  return { savedAddressSelected: true, nativeIdentityProven: true, persistedDestinationProven: true, checkoutTransitionProven: true, profileWritePerformed: false, paymentSubmitted: false };
}

export async function runDstAddressJourney(page, config, entry, reads, addCart, adapters = {}) {
  const ops = { openDstDelivery, selectDstSavedAddress, continueDstPayment, proveDstDestination,
    dstShippingFixture, editDstDelivery, enterDstUnsavedShipping, ...adapters };
  const cart = await addCart();
  await ops.openDstDelivery(page, cart, config, entry);
  const saved = await ops.selectDstSavedAddress(page, reads);
  const savedOptions = entry.market === 'MX' && entry.store === 'EPP' ? { expectedDestination: saved } : undefined;
  await ops.continueDstPayment(page, config, entry, savedOptions);
  await ops.proveDstDestination(page, reads, saved);
  if (entry.action === 'saved') return;
  if (entry.action !== 'switch') throw Error('DST_ADDRESS_JOURNEY_ACTION_INVALID');
  const fixture = ops.dstShippingFixture(config, entry);
  if (hasFixture(saved, fixture)) throw Error('DST_APPROVED_DISTINCT_SHIPPING_FIXTURE_REQUIRED');
  await ops.editDstDelivery(page, config, entry);
  // The native Edit must preserve the first destination before any change.
  contracts.verifyCartDestination(await reads.read('cart'), saved);
  await ops.enterDstUnsavedShipping(page, config, entry, fixture);
  await ops.continueDstPayment(page, config, entry, { fresh: true });
  const next = (await reads.read('cart')).deliveryAddress;
  if (!hasFixture(next, fixture) || contracts.sameAddress(next, saved)) throw Error('DST_CHANGED_ADDRESS_NOT_PERSISTED');
  await ops.proveDstDestination(page, reads, next);
}
