import { expect } from '@playwright/test';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import runtime from '../../utils/eppRuntimeData.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';
import { reachDelivery } from './dstQuickWins';

export async function enterMxUnsavedShipping(page, checkout, address) {
  const mode = page.getByRole('radio', { name: /Nueva direcci[oó]n|New address/i }).filter({ visible: true }).first();
  await expect(mode).toBeVisible(); await mode.check({ force: true }); await expect(mode).toBeChecked();
  const proof = await checkout.fillDelivery(address, { registered: true });
  expect(proof.lookupStatus).toBe(200);
  expect(Boolean(proof.selectedColonia && proof.district && proof.region)).toBe(true);
  // Existing PO reads back postcode/street/number and native postal lookup.
  const saves = page.getByRole('checkbox', { name: /Guardar.*(direcci[oó]n|env[ií]o|Mi cuenta)|Save.*address/i }).filter({ visible: true });
  for (let i = 0; i < await saves.count(); i++) {
    const save = saves.nth(i); if (await save.isChecked()) await save.uncheck({ force: true });
    await expect(save).not.toBeChecked();
  }
}

export async function runMxAddressPrefix(page, cart, config, entry) {
  if (entry.market !== 'MX' || !['BASE_STORE', 'EPP'].includes(entry.store)) throw new Error('DST_MX_ADDRESS_SCOPE_NOT_REVIEWED');
  const data = entry.store === 'EPP' ? runtime.getEppRuntimeData(config) : null;
  const address = entry.store === 'EPP' ? data?.delivery : { postalCode: '01000', street: 'Avenida Revolucion', exteriorNumber: '1000' };
  if (entry.action !== 'saved' && (!address || !['postalCode', 'street', 'exteriorNumber'].every(k => typeof address[k] === 'string' && address[k].trim()))) throw new Error('DST_APPROVED_MX_SHIPPING_FIXTURE_REQUIRED');
  if (entry.store === 'EPP') {
    const contact = runtime.getEppContact(config);
    if (!contact) throw new Error('DST_APPROVED_MX_PROGRAMME_CONTACT_REQUIRED');
    await cart.proceedToAuthenticatedCheckout(); await business.proveCheckout(page, config);
    if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) await business.completeContact(page, config, contact);
  } else await reachDelivery(page, cart, 'MX');
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  const checkout = new MxCheckoutPage(page, entry.store === 'EPP' ? { storefront: config } : undefined);
  await checkout.waitForRegisteredAddressModes();
  if (entry.action === 'saved') {
    const saved = page.getByRole('radio', { name: /Direcci[oó]n guardada|Saved address/i }).filter({ visible: true }).first();
    await expect(saved).toBeVisible(); await saved.locator('xpath=ancestor::mat-radio-button[1]').click();
    await expect(saved).toBeChecked(); await checkout.validateCheckoutSummary(config.sku);
    throw new Error('DST_OFFICIAL_GAP: saved mode and checkout summary proven; selected saved-address row/readback and causal Payment transition remain unverified. No profile fixture created.');
  }
  await enterMxUnsavedShipping(page, checkout, address);
  if (['save', 'edit'].includes(entry.action)) {
    await expect(page.getByRole('checkbox', { name: /Guardar.*(direcci[oó]n|env[ií]o|Mi cuenta)|Save.*address/i }).filter({ visible: true }).first()).toBeVisible();
  }
  throw new Error(`DST_OFFICIAL_GAP: ${entry.action}: new Shipping/postal lookup and unsaved field readbacks proven; official Billing fields/mass, dual Hybris persistence or Payment-to-Edit updated readback remain unavailable. No profile write or financial submit.`);
}
