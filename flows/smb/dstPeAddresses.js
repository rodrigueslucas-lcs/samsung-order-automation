import { expect } from '@playwright/test';
import CheckoutPage from '../../pages/CheckoutPage';
import { testData } from '../../utils/testData';
import runtime from '../../utils/eppRuntimeData.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';
import { reachDelivery } from './dstQuickWins';
import { eppContact } from './dstSummaryScenarios';
import { acceptPeEppTerms } from '../eppPeCheckout';
import { invalidPeAddress } from './dstQuickWinAssertions';

function requiredAddress(value, billing = false) {
  const keys = ['department', 'province', 'district', 'street', 'number', ...(billing ? ['companyName', 'companyTaxNumber'] : [])];
  if (!value || !keys.every(key => typeof value[key] === 'string' && value[key].trim())) {
    throw new Error('DST_APPROVED_PE_ADDRESS_FIXTURE_REQUIRED: values suppressed.');
  }
  return value;
}

export function peAddressFixtures(config, store, { distinct = false } = {}) {
  const shipping = requiredAddress(store === 'EPP' ? runtime.getEppRuntimeData(config)?.delivery : testData.address);
  // The existing PE billing fixture is shared, not a generated customer/address.
  const billing = requiredAddress(testData.billingAddress, true);
  if (distinct && ['department', 'province', 'district', 'street', 'number'].every(key => shipping[key] === billing[key])) {
    throw new Error('DST_DISTINCT_PE_BILLING_FIXTURE_REQUIRED: shipping and billing must differ.');
  }
  return { shipping, billing };
}

export async function assertPeBilling(page, billing) {
  const panel = page.locator('app-billing-address-v2');
  await expect(panel.getByRole('checkbox', { name: 'Deseo factura', exact: true })).toBeChecked();
  for (const [name, value] of [['companyName', billing.companyName], ['companyTaxNumber', billing.companyTaxNumber], ['line1', billing.street], ['line2', billing.number]]) {
    await expect(panel.getByRole('textbox', { name, exact: true })).toHaveValue(value);
  }
  for (const [name, key] of [['Departamento', 'department'], ['Provincia', 'province'], ['Distrito', 'district']]) {
    expect((await panel.getByRole('combobox', { name, exact: true }).textContent()).trim(), `Billing ${key} readback`).toBe(billing[key]);
  }
}

export async function keepPeAddressUnsaved(page) {
  const save = page.getByRole('tabpanel', { name: 'Envío', exact: true })
    .getByRole('checkbox', { name: /Guardar datos de env[ií]o en Mi cuenta/i });
  await expect(save).toBeVisible();
  if (await save.isChecked()) await save.uncheck();
  await expect(save).not.toBeChecked();
  return save;
}

export async function selectPeNewBillingAddress(page) {
  const billing = page.locator('app-billing-address-v2');
  await billing.getByRole('checkbox', { name: 'Deseo factura', exact: true }).check();
  // Existing identities can default to a saved billing address. Its location
  // fields appear only after this native, billing-scoped mode selection.
  const fresh = billing.getByRole('radio', { name: 'Nueva dirección', exact: true });
  if (await fresh.isVisible()) {
    // Material's native radio input is covered by its touch target. Use the
    // visible label, as the existing shipping PO does, then prove selection.
    await billing.locator('span').getByText('Nueva dirección', { exact: true }).click();
    await expect(fresh).toBeChecked();
  }
  await expect(billing.getByRole('combobox', { name: 'Departamento', exact: true })).toBeVisible();
}

export async function runPeAddressCase(page, cart, config, entry) {
  if (entry.market !== 'PE' || !['BASE_STORE', 'EPP'].includes(entry.store)) throw new Error('DST_PE_ADDRESS_SCOPE_NOT_REVIEWED');
  const fixtures = entry.action === 'saved' ? null : entry.action === 'invalid'
    ? { shipping: requiredAddress(entry.store === 'EPP' ? runtime.getEppRuntimeData(config)?.delivery : testData.address) }
    : peAddressFixtures(config, entry.store, { distinct: entry.action === 'billing' });
  if (entry.store === 'EPP') {
    await cart.proceedToAuthenticatedCheckout();
    await business.proveCheckout(page, config);
    if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) await eppContact(page, config);
  } else await reachDelivery(page, cart, 'PE');
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  const checkout = new CheckoutPage(page, entry.store === 'EPP' ? { storefront: config } : undefined);
  if (entry.action === 'invalid') {
    await checkout.selectNewAuthenticatedAddress();
    await keepPeAddressUnsaved(page);
    return invalidPeAddress(page, checkout, fixtures.shipping);
  }
  if (entry.action === 'saved') {
    await checkout.selectSavedAddressAndValidate();
  } else {
    const { shipping, billing } = fixtures;
    await checkout.selectNewAuthenticatedAddress();
    await keepPeAddressUnsaved(page);
    await checkout.fillAddress(shipping);
    await checkout.validateAddressValues(shipping);
    // Invoice PO owns native selection; DST additionally proves identity fields.
    await selectPeNewBillingAddress(page);
    await checkout.validateDifferentBillingAddress(billing);
    await assertPeBilling(page, billing);
    await checkout.validateAddressValues(shipping); // Billing must not overwrite Shipping.
    if (entry.action === 'new') return;
    if (['save', 'edit'].includes(entry.action)) {
      await expect(await keepPeAddressUnsaved(page)).toBeVisible();
      throw new Error(entry.action === 'save'
        ? 'DST_OFFICIAL_GAP: Shipping/Billing entry and Save control proven; native Hybris persistence contract for both addresses remains unverified. No profile write attempted.'
        : 'DST_OFFICIAL_GAP: new Shipping/Billing entry proven; native Save, Payment→Edit round-trip and updated backend/readback contract remain unverified. No profile write attempted.');
    }
  }
  if (!['saved', 'billing'].includes(entry.action)) throw new Error('DST_PE_ADDRESS_ACTION_NOT_REVIEWED');
  await checkout.selectShippingMethod();
  if (entry.store === 'EPP') await acceptPeEppTerms(page);
  else await checkout.acceptTerms();
  await checkout.continueToPayment();
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  if (entry.store === 'EPP') business.assertStoreRoute(page.url(), config, /^checkout\//);
  // Payment navigation is required; no PaymentPage submission is invoked.
}
