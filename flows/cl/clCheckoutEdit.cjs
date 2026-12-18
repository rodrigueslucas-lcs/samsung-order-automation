const { randomBytes } = require('node:crypto');
const { expect } = require('@playwright/test');
const contracts = require('../../utils/dstAddressContracts.cjs');
const { ownedAddressSession } = require('../../utils/dstOwnedAddressWrites.cjs');

// CL S2, Boleta with "same as shipping": one native Save creates two
// independent rows. A match on the street alone cannot identify either role.
function matchesRole(row, fixture) {
  return row?.line2 === fixture.street && row.line1 === fixture.number &&
    row.town === fixture.commune && row.region?.name === 'Metropolitana de Santiago' &&
    row.shippingAddress === fixture.shipping && row.billingAddress === !fixture.shipping &&
    row.defaultAddress === false && row.visibleInAddressBook === true;
}

function verifyPair(cart, saved, fixtures) {
  const destinations = [cart.deliveryAddress, cart.billingAddress];
  if (saved.length !== 2 || saved[0].id === saved[1].id ||
      destinations.some((row, i) => !row?.id || row.id !== saved[i].id ||
        !matchesRole(saved[i], fixtures[i]) || !matchesRole(row, fixtures[i]) ||
        row.isUserWantTaxInvoice !== false)) {
    throw Error('CL_CHECKOUT_ADDRESS_PAIR_NOT_PROVEN');
  }
  contracts.verifyCartDestination(cart, saved[0]);
}

async function saveCheckoutPair(page, reads, address, enterShipping, afterSave) {
  contracts.requireProfileWrite();
  const url = new URL(page.url());
  if (url.origin !== 'https://stg2.shop.samsung.com' || url.pathname !== '/cl/checkout/one' ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_DELIVERY' ||
      reads.scope.api !== 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/') {
    throw Error('CL_CHECKOUT_ADDRESS_SCOPE_REQUIRED');
  }
  const street = 'QA AUTOMATION ' + Array.from(randomBytes(8), b => String.fromCharCode(65 + b % 26)).join('');
  const before = await reads.read('addresses');
  if (contracts.addresses(before).some(row => row.line2 === street)) throw Error('CL_CHECKOUT_ADDRESS_MARKER_EXISTS');
  const fixtures = [true, false].map(shipping => ({ ...address, street, shipping }));
  const session = ownedAddressSession(page, reads, before, fixtures, matchesRole);
  let failure;
  try {
    const step = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    await enterShipping(page, step, fixtures[0], { preserveSave: true });
    const save = step.locator('app-customer-address-v2 input[name="saveInAddressBook"]');
    await expect(save).toBeEnabled();
    if (!await save.isChecked()) await save.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
    await expect(save).toBeChecked();
    const option = step.locator('input[name="group0delivery_mode_option"]:visible').first();
    if (await option.count()) {
      await option.locator('xpath=ancestor::mat-radio-button[1]').click();
      await expect(option).toBeChecked();
    }
    const terms = step.locator('input[name="termsAndCondition"]:visible');
    if (!await terms.isChecked()) await terms.check({ force: true });
    await expect(terms).toBeChecked();
    const billing = step.locator('app-billing-address-v2');
    await expect(billing.locator('input[name="companyDetails"]')).not.toBeChecked();
    await expect(billing.locator('input[name="sameAsShipping"]')).toBeChecked();
    await expect(save).toBeChecked();
    const next = page.getByRole('button', { name: /Continuar al pago/i });
    await expect(next).toBeEnabled({ timeout: 30000 });
    await next.click();
    await expect(page).toHaveURL(u => u.origin === url.origin && u.pathname === url.pathname &&
      u.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT', { timeout: 60000 });
    const saved = await session.proveSaved();
    verifyPair(await reads.read('cart'), saved, fixtures);
    if (afterSave) await afterSave(street);
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try { await session.cleanup(); }
    catch (error) {
      if (failure) throw new AggregateError([failure, error], 'CL_CHECKOUT_ADDRESS_AND_CLEANUP_FAILED');
      throw error;
    }
  }
  return { shippingAndBillingPersisted: true, matchedDistinctCartIds: true, ownedAddressCleanup: true, paymentSubmitted: false };
}

module.exports = { saveCheckoutPair, matchesRole, verifyPair };
