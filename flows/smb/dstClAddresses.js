import { expect } from '@playwright/test';
import { reachDelivery } from './dstQuickWins';
import { eppContact } from './dstSummaryScenarios';
import runtime from '../../utils/eppRuntimeData.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';
import { selectClCheckoutOption } from '../cl/qstFlows';
import { continueClRegisteredDeliveryToPayment } from '../cl/paymentFlows';
import { selectClEppReceipt } from '../eppClCheckout';
import { enterClBilling } from './dstClBilling';

export function clShippingFixture(config, store) {
  // Base values are the existing QST new-address fixture, not a new mass/SKU.
  const value = store === 'EPP' ? runtime.getEppRuntimeData(config)?.delivery
    : { region: 'Metropolitana', commune: config.checkoutCommune, street: 'QA AUTOMATION CHECKOUT', number: '123' };
  if (!value || !['region', 'commune', 'street', 'number'].every(key => typeof value[key] === 'string' && value[key].trim())) throw new Error('DST_APPROVED_CL_SHIPPING_FIXTURE_REQUIRED');
  return value;
}

export async function selectClSavedDestination(shipping, commune, { retainSelected = false } = {}) {
  const saved = shipping.getByRole('radio', { name: /^Mis direcciones$/i });
  await expect(saved).toBeVisible();
  if (!(await saved.isChecked())) await saved.locator('xpath=ancestor::mat-radio-button[1]').click();
  await expect(saved).toBeChecked();
  const pattern = new RegExp(commune.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const matches = shipping.getByRole('radio', { name: pattern });
  let address = matches;
  // Never pick an arbitrary address or create profile data to satisfy this TC.
  if (retainSelected && await matches.count() > 1) {
    const selected = [];
    for (let index = 0; index < await matches.count(); index++) {
      const candidate = matches.nth(index);
      if (await candidate.isChecked()) selected.push(candidate);
    }
    if (selected.length !== 1) throw new Error('DST_CL_SAVED_DESTINATION_SELECTION_AMBIGUOUS');
    [address] = selected;
  } else await expect(address).toHaveCount(1);
  await expect(address).toBeVisible();
  if (!(await address.isChecked())) await address.locator('xpath=ancestor::mat-radio-button[1]').click();
  await expect(address).toBeChecked();
}

export async function enterClShipping(page, shipping, address, { preserveSave = false } = {}) {
  const fresh = page.getByRole('radio', { name: /A[nñ]adir nueva direcci[oó]n/i });
  await expect(fresh).toBeVisible();
  if (!(await fresh.isChecked())) await fresh.locator('xpath=ancestor::mat-radio-button[1]').click();
  await expect(fresh).toBeChecked();
  const region = shipping.locator('mat-select[name="regionIso"]:visible').first();
  const town = shipping.locator('mat-select[name="town"]:visible').first();
  await selectClCheckoutOption(page, region, new RegExp(address.region.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  await selectClCheckoutOption(page, town, address.commune);
  await expect(region).toContainText(address.region);
  await expect(town).toContainText(address.commune);
  for (const [name, value] of [['line2', address.street], ['line1', address.number]]) {
    const field = shipping.locator(`input[name="${name}"]:visible`).first();
    await field.fill(value); await expect(field).toHaveValue(value);
  }
  const save = shipping.locator('app-customer-address-v2 input[name="saveInAddressBook"]:visible');
  await expect(save).toBeVisible();
  if (preserveSave) return;
  if (await save.isChecked()) await save.uncheck();
  await expect(save).not.toBeChecked();
}

export async function runClAddressCase(page, cart, config, entry) {
  if (entry.market !== 'CL' || !['BASE_STORE', 'EPP'].includes(entry.store)) throw new Error('DST_CL_ADDRESS_SCOPE_NOT_REVIEWED');
  const address = clShippingFixture(config, entry.store);
  if (entry.store === 'EPP') {
    await cart.proceedToAuthenticatedCheckout();
    await business.proveCheckout(page, config);
    if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) await eppContact(page, config);
  } else await reachDelivery(page, cart, 'CL');
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  if (entry.action === 'saved') {
    await selectClSavedDestination(shipping, address.commune, { retainSelected: true });
    if (entry.store === 'EPP') await selectClEppReceipt(shipping);
    await continueClRegisteredDeliveryToPayment(page, { ...(entry.store === 'EPP' ? { storefront: config } : {}) });
    await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
    if (entry.store === 'EPP') business.assertStoreRoute(page.url(), config, /^checkout\//);
    return;
  }
  await enterClShipping(page, shipping, address);
  const billing = await enterClBilling(page, shipping);
  for (const [name, value] of [['line2',address.street],['line1',address.number]]) {
    await expect(shipping.locator(`input[name="${name}"]:visible`).first()).toHaveValue(value);
  }
  if (entry.action === 'new') return;
  if (entry.action === 'billing') {
    if (address.street === billing.street && address.number === billing.number) throw new Error('DST_DISTINCT_CL_BILLING_FIXTURE_REQUIRED');
    await continueClRegisteredDeliveryToPayment(page, { addressReady: true, receipt: 'FACTURA', ...(entry.store === 'EPP' ? { storefront: config } : {}) });
    await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
    if (entry.store === 'EPP') business.assertStoreRoute(page.url(), config, /^checkout\//);
    return;
  }
  throw new Error(`DST_OFFICIAL_GAP: ${entry.action}: new Shipping/Billing readbacks and unchecked Save controls proven; dual Hybris persistence or Payment-to-Edit contract remains unverified. No profile write or payment submitted.`);
}
