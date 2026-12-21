const { randomBytes } = require('node:crypto');
const { expect } = require('@playwright/test');
const contracts = require('../../utils/dstAddressContracts.cjs');
const { ownedAddressSession } = require('../../utils/dstOwnedAddressWrites.cjs');
const { openClDeliveryAddress } = require('../../utils/clQstAddressProof.cjs');
const programme = require('../../utils/clDstEppCheckoutEdit.cjs');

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

// Before Save, cleanup may need to reconcile a partial pair. After Save,
// only the two proven IDs may be reconciled, including after a failed Edit.
function checkoutOwnership() {
  let ids, changed;
  return {
    pin(saved) {
      if (ids || saved.length !== 2 || saved[0].id === saved[1].id ||
          saved.some(row => !/^[A-Za-z0-9_-]+$/.test(row.id || ''))) {
        throw Error('CL_CHECKOUT_ADDRESS_IDS_REQUIRED');
      }
      ids = saved.map(row => row.id);
    },
    allowChange(fixture) {
      if (!ids || !fixture.shipping || changed) throw Error('CL_CHECKOUT_EDIT_SCOPE_REQUIRED');
      changed = fixture;
    },
    matches(row, fixture) {
      if (ids && row.id !== ids[fixture.shipping ? 0 : 1]) return false;
      if (changed && fixture.shipping && row.apartment !== fixture.apartment) return false;
      return matchesRole(row, fixture) || Boolean(changed && fixture.shipping && matchesRole(row, changed));
    },
  };
}

function editedPairPersisted(payload, saved, changed, billing) {
  const rows = contracts.addresses(payload);
  const shippingRow = rows.find(row => row.id === saved[0].id);
  const billingRow = rows.find(row => row.id === saved[1].id);
  return matchesRole(shippingRow, changed) && shippingRow.apartment === changed.apartment &&
    matchesRole(billingRow, billing) && billingRow.apartment === saved[1].apartment &&
    rows.filter(row => row.line2 === changed.street || row.line2 === billing.street).length === 2;
}

async function editSavedShipping(page, reads, saved, fixtures, changed, ownership, alianzas) {
  const [original, billing] = fixtures;
  if (saved[0].apartment !== original.apartment) throw Error('CL_CHECKOUT_APARTMENT_NOT_PERSISTED');
  // The Payment URL can precede the summary rendered after saving the address pair.
  await openClDeliveryAddress(page, { editTimeout: 30000, alianzas: Boolean(alianzas) });
  const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] app-customer-address-v2');
  const mode = shipping.locator('input[name="addressOptionShipping"][value="SAVED_ADDRESS"]');
  await expect(mode).toHaveCount(1);
  if (!await mode.isChecked()) await mode.locator('xpath=ancestor::mat-radio-button[1]').getByText(/Mis direcciones/i).click();
  await expect(mode).toBeChecked();
  const radio = page.locator('input[type="radio"][value="' + saved[0].id + '"]');
  const card = shipping.locator('app-address-list-v2 .address-box').filter({ has:radio });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(original.street);
  const selected = card.locator(radio);
  if (!await selected.isChecked()) await selected.locator('xpath=ancestor::mat-radio-button[1]').click();
  await expect(selected).toBeChecked();
  await card.locator('.saved-address__actions a.actions__edit').filter({ hasText:/Editar/i }).click();
  const street = shipping.locator('input[name="line2"]:visible');
  const number = shipping.locator('input[name="line1"]:visible');
  await expect(street).toHaveValue(original.street);
  await expect(number).toHaveValue(original.number);
  await expect(shipping.locator('input[name="apartment"]:visible')).toHaveValue(original.apartment);
  await expect(shipping.locator('mat-select[name="regionIso"]:visible')).toContainText(original.region);
  await expect(shipping.locator('mat-select[name="town"]:visible')).toContainText(original.commune);
  await street.fill(changed.street);
  await number.fill(changed.number);
  await expect(street).toHaveValue(changed.street);
  await expect(number).toHaveValue(changed.number);
  const save = shipping.getByRole('button', { name:/^Guardar(?: cambios| direcci[oó]n)?$/i });
  await expect(save).toBeEnabled();
  if (alianzas) {
    programme.assertDelivery(page.url(), reads);
    await alianzas.verifyOwner();
  }
  ownership.allowChange(changed);
  const book = reads.scope.api + 'addresses';
  const protect = route => {
    const request = route.request();
    const url = new URL(request.url());
    if (['GET','OPTIONS','HEAD'].includes(request.method()) ||
        (['PATCH','PUT'].includes(request.method()) && url.origin + url.pathname === book + '/' + saved[0].id)) {
      return route.fallback();
    }
    return route.abort('blockedbyclient');
  };
  await page.route(book + '**', protect);
  try {
    await save.click();
    await expect(card).toContainText(changed.street);
    await expect(card).toContainText(new RegExp('\\b' + changed.number + '\\b'));
    await expect.poll(async () => editedPairPersisted(await reads.read('addresses'), saved, changed, billing),
      { timeout:30000, message:'The edited shipping address and original billing address must retain their own IDs' }
    ).toBe(true);
  } finally {
    await page.unroute(book + '**', protect);
  }
}

async function saveCheckoutPair(page, reads, address, enterShipping, { edit = false, afterSave, alianzas } = {}) {
  contracts.requireProfileWrite();
  const url = new URL(page.url());
  if (alianzas) {
    programme.assertScope(alianzas.config, alianzas.info);
    programme.assertDelivery(page.url(), reads);
    if (!edit || typeof alianzas.continueToPayment !== 'function' || typeof alianzas.verifyOwner !== 'function') {
      throw Error('CL_EPP_CHECKOUT_EDIT_ADAPTER_REQUIRED');
    }
    await alianzas.verifyOwner();
  } else if (url.origin !== 'https://stg2.shop.samsung.com' || url.pathname !== '/cl/checkout/one' ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_DELIVERY' ||
      reads.scope.api !== 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/') {
    throw Error('CL_CHECKOUT_ADDRESS_SCOPE_REQUIRED');
  }
  const street = 'QA AUTOMATION ' + Array.from(randomBytes(8), b => String.fromCharCode(65 + b % 26)).join('');
  const before = await reads.read('addresses');
  const fixtures = [true, false].map(shipping => ({ ...address, street, shipping }));
  if (edit) fixtures[0].apartment = '101';
  const changed = edit && { ...fixtures[0], street:street + ' B', number:'124' };
  if (contracts.addresses(before).some(row => row.line2 === street || (edit && row.line2 === changed.street))) {
    throw Error('CL_CHECKOUT_ADDRESS_MARKER_EXISTS');
  }
  const ownership = checkoutOwnership();
  const session = ownedAddressSession(page, reads, before, fixtures, ownership.matches);
  let failure;
  try {
    const step = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    await enterShipping(page, step, fixtures[0], { preserveSave: true });
    if (edit) {
      const apartment = step.locator('app-customer-address-v2 input[name="apartment"]:visible');
      await apartment.fill(fixtures[0].apartment);
      await expect(apartment).toHaveValue(fixtures[0].apartment);
    }
    const save = step.locator('app-customer-address-v2 input[name="saveInAddressBook"]');
    await expect(save).toBeEnabled();
    if (!await save.isChecked()) await save.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
    await expect(save).toBeChecked();
    if (alianzas) {
      programme.assertDelivery(page.url(), reads);
      await alianzas.verifyOwner();
      await alianzas.continueToPayment(step, save);
    } else {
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
    }
    await expect(page).toHaveURL(u => u.origin === url.origin && u.pathname === url.pathname &&
      u.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT', { timeout: 60000 });
    const saved = await session.proveSaved();
    ownership.pin(saved);
    verifyPair(await reads.read('cart'), saved, fixtures);
    if (edit) await editSavedShipping(page, reads, saved, fixtures, changed, ownership, alianzas);
    if (afterSave) await afterSave(edit ? changed.street : street);
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try {
      if (alianzas) await alianzas.verifyOwner();
      await session.cleanup();
    }
    catch (error) {
      if (failure) throw new AggregateError([failure, error], 'CL_CHECKOUT_ADDRESS_AND_CLEANUP_FAILED');
      throw error;
    }
  }
  return { shippingAndBillingPersisted: true, matchedDistinctCartIds: true, ownedAddressCleanup: true,
    ...(edit ? { checkoutEditPrefillVerified:true, shippingEditPersistedOnSameId:true } : {}), paymentSubmitted: false };
}

module.exports = { saveCheckoutPair, matchesRole, verifyPair, checkoutOwnership, editedPairPersisted };
