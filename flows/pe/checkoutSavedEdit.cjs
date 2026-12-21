const { randomBytes } = require('node:crypto');
const { test, expect } = require('@playwright/test');
const contracts = require('../../utils/dstAddressContracts.cjs');
const { ownedAddressSession } = require('../../utils/dstOwnedAddressWrites.cjs');

function matches(row, fixture) {
  return row?.line1 === fixture.street && row.line2 === fixture.number &&
    [[row.region?.name, fixture.department], [row.town, fixture.province], [row.district, fixture.district]]
      .every(([actual, expected]) => contracts.normalized(expected) &&
        contracts.normalized(actual) === contracts.normalized(expected));
}

function ownership(before, original, changed) {
  const marked = row => [original.street, changed.street].includes(row.line1);
  const baseline = contracts.addresses(before);
  if (baseline.some(marked)) throw Error('PE_CHECKOUT_ADDRESS_MARKER_EXISTS');
  let id, editing = false;
  return {
    pin(row) {
      if (id || !/^[A-Za-z0-9_-]+$/.test(row?.id || '') || baseline.some(old => old.id === row.id) ||
          !matches(row, original)) throw Error('PE_CHECKOUT_NEW_ADDRESS_REQUIRED');
      id = row.id;
    },
    allowEdit() {
      if (!id || editing) throw Error('PE_CHECKOUT_EDIT_SCOPE_REQUIRED');
      editing = true;
    },
    owns(row) {
      return (!id || row.id === id) && (matches(row, original) || (editing && matches(row, changed)));
    },
    persisted(payload) {
      const rows = contracts.addresses(payload).filter(marked);
      return Boolean(id && rows.length === 1 && rows[0].id === id && matches(rows[0], editing ? changed : original));
    },
  };
}

async function proveForm(shipping, fixture) {
  const fields = [
    ['Departamento', fixture.department], ['Provincia', fixture.province], ['Distrito', fixture.district],
  ];
  for (const [name, value] of fields) {
    const field = shipping.getByRole('combobox', { name: new RegExp(name, 'i') });
    await expect(field).toBeVisible();
    await expect.poll(async () => contracts.normalized(await field.innerText()) === contracts.normalized(value),
      { message: 'PE checkout must retain ' + name }).toBe(true);
  }
  const street = shipping.getByRole('textbox', { name: 'line1', exact: true });
  const number = shipping.getByRole('textbox', { name: 'line2', exact: true });
  await expect(street).toHaveValue(fixture.street);
  await expect(number).toHaveValue(fixture.number);
  return { street, number };
}

async function selectCard(page, shipping, row) {
  const mode = shipping.locator('input[name="addressOptionShipping"][value="SAVED_ADDRESS"]');
  await expect(mode).toHaveCount(1);
  if (!await mode.isChecked()) await mode.locator('xpath=ancestor::mat-radio-button[1]').click();
  await expect(mode).toBeChecked();
  const radio = page.locator('input[type="radio"][value="' + row.id + '"]');
  const card = shipping.locator('app-address-list-v2 .address-box').filter({ has: radio });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(row.line1);
  await expect(card).toContainText(new RegExp('\\b' + row.line2 + '\\b'));
  const selected = card.locator(radio);
  if (!await selected.isChecked()) await selected.locator('xpath=ancestor::mat-radio-button[1]').click();
  await expect(selected).toBeChecked();
  return { card, selected };
}

function editGuard(book, id) {
  let sent = false;
  return route => {
    const request = route.request(), url = new URL(request.url());
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return route.fallback();
    if (!sent && ['PUT', 'PATCH'].includes(request.method()) && url.origin + url.pathname === book + '/' + id) {
      sent = true;
      return route.fallback();
    }
    return route.abort('blockedbyclient');
  };
}

async function saveAndEdit(page, reads, checkout, address, { editPeDestination, ensurePeRequiredTerms }) {
  contracts.requireProfileWrite();
  const url = new URL(page.url());
  if (url.origin !== reads.scope.root.origin || url.pathname !== '/pe/checkout/one' ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_DELIVERY' || reads.scope.site !== 'pe') {
    throw Error('PE_CHECKOUT_DELIVERY_SCOPE_REQUIRED');
  }
  const marker = Array.from(randomBytes(10), byte => String.fromCharCode(65 + byte % 26)).join('');
  const original = { ...address, street: 'QA AUTOMATION ' + marker, number: '297' };
  const changed = { ...original, street: original.street + ' B', number: '298' };
  const before = await reads.read('addresses');
  const owner = ownership(before, original, changed);
  const session = ownedAddressSession(page, reads, before, [original], owner.owns);
  const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] app-customer-address-v2');
  const toPayment = async () => {
    await checkout.selectShippingMethod();
    await ensurePeRequiredTerms(page);
    await checkout.continueToPayment();
    await expect(page).toHaveURL(current => current.origin === url.origin && current.pathname === url.pathname &&
      current.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT', { timeout: 60000 });
  };
  const proveDestination = async (id, fixture) => {
    const cart = await reads.read('cart');
    contracts.verifyCartDestination(cart, { id, line1: fixture.street, line2: fixture.number });
    if (!matches(cart.deliveryAddress, fixture) || !owner.persisted(await reads.read('addresses'))) {
      throw Error('PE_CHECKOUT_SAVED_DESTINATION_MISMATCH');
    }
    const summary = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] .address-details__delivery-address:visible');
    await expect(summary).toContainText(fixture.street, { timeout: 30000 });
    await expect(summary).toContainText(new RegExp('\\b' + fixture.number + '\\b'));
  };
  let failure;
  try {
    await test.step('3. Enter both address lines and location and select Save for future use', async () => {
      await checkout.saveNewAuthenticatedAddress(original);
      await proveForm(shipping, original);
      await expect(shipping.getByRole('checkbox', { name: /Guardar datos de env[ií]o en Mi cuenta/i })).toBeChecked();
    });
    const saved = await test.step('4. Reach Payment and verify the newly saved Delivery destination', async () => {
      await toPayment();
      const [row] = await session.proveSaved();
      owner.pin(row);
      await proveDestination(row.id, original);
      return row;
    });
    const { card, selected } = await test.step('5. Edit the saved shipping card from checkout', async () => {
      await editPeDestination(page);
      const target = await selectCard(page, shipping, saved);
      await target.card.locator('.saved-address__actions a.actions__edit:visible').filter({ hasText: /Editar/i }).click();
      return target;
    });
    const fields = await test.step('6. Verify both original lines, department, province and district',
      () => proveForm(shipping, original));
    const book = reads.scope.api + 'addresses';
    const guard = editGuard(book, saved.id);
    await page.route(book + '**', guard);
    try {
      await test.step('7. Change both lines and save the same address', async () => {
        await fields.street.fill(changed.street);
        await fields.number.fill(changed.number);
        await proveForm(shipping, changed);
        const save = shipping.getByRole('button', { name: /^Guardar(?: cambios| direcci[oó]n)?$/i });
        await expect(save).toBeEnabled();
        if (!owner.persisted(await reads.read('addresses'))) throw Error('PE_CHECKOUT_ORIGINAL_ADDRESS_CHANGED');
        owner.allowEdit();
        await save.click();
      });
      await test.step('8. Confirm the selected card, address book and checkout reflect both changes', async () => {
        await expect(card).toContainText(changed.street);
        await expect(card).toContainText(new RegExp('\\b' + changed.number + '\\b'));
        await expect(selected).toBeChecked();
        await expect.poll(async () => owner.persisted(await reads.read('addresses')), { timeout: 30000 }).toBe(true);
        await toPayment();
        await proveDestination(saved.id, changed);
      });
    } finally {
      await page.unroute(book + '**', guard);
    }
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try {
      await test.step('Remove only the new QA address and verify cleanup', () => session.cleanup());
    } catch (cleanup) {
      if (failure) throw new AggregateError([failure, cleanup], 'PE checkout and address cleanup both failed');
      throw cleanup;
    }
  }
}

module.exports = { saveAndEdit, matches, ownership, editGuard };
