const { expect } = require('@playwright/test');
const contracts = require('../../utils/dstAddressContracts.cjs');
const { ownedAddressSession } = require('../../utils/dstOwnedAddressWrites.cjs');

const entry = Object.freeze({ id: 'SAM-24943', market: 'CO', store: 'EPP' });
const root = 'https://stg2.shop.samsung.com/co/multistore/co_epp_agre/co_epp_agre/';
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co_epp_agre/users/current/';

function assertScope(cfg, info, env = process.env) {
  contracts.requireProfileWrite(env);
  if (!info.title.startsWith(entry.id + ' ') || info.retry || info.repeatEachIndex ||
      cfg.market !== 'CO' || cfg.environment !== 'S2' || cfg.program !== 'co_epp_agre' ||
      cfg.authSlot !== 'primary' || (cfg.apiSite && cfg.apiSite !== cfg.program) ||
      cfg.rootUrl?.href !== root || cfg.cartUrl?.href !== root + 'cart' ||
      !/^[A-Z0-9-]+$/.test(cfg.sku || '') || cfg.pdpUrl?.href !== root + 'p/' + cfg.sku ||
      env.TEST_MARKET !== 'CO' || env.TEST_STORE !== 'EPP' || env.TEST_SUITE !== 'DST' ||
      env.DST_PRIORITY !== 'P2' || env.DST_ENVIRONMENT !== 'S2' || env.ENVIRONMENT !== 'S2' ||
      env.DST_DIRECT_ORDER_ID || env.ALLOW_ORDER_SUBMIT !== '0' || env.ALLOW_PAYMENT_SUBMIT !== '0' ||
      env.ALLOW_REWARDS_REDEEM !== '0' || env.ALLOW_CRONJOB_RUN === '1') {
    throw Error('CO_EPP_CHECKOUT_EDIT_SCOPE_REQUIRED');
  }
}

function assertStep(value, reads, step) {
  const url = new URL(value);
  if (!['CONTACT_INFO', 'DELIVERY', 'PAYMENT'].includes(step) || url.origin + url.pathname !== root + 'checkout/one' ||
      url.username || url.password || url.searchParams.getAll('step').length !== 1 ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_' + step || reads.scope.api !== api) {
    throw Error('CO_EPP_CHECKOUT_EDIT_STEP_REQUIRED');
  }
}

// CO's saved shipping DTO splits the office type, street and apartment.
// Billing carries the complete address on line 1. Never use substring matches
// for the synthetic numbers: 113-1 must not authorize access to 113-10.
function matchesAddress(row, fixture) {
  const norm = contracts.normalized;
  if (!row || !/^bogota(?:dc)?$/.test(norm(row.town))) return false;
  return fixture.shipping
    ? norm(row.line1) === 'oficina' && norm(row.line2) === norm('Carrera 7 ' + fixture.number + ' Usaquen') &&
        String(row.apartment) === '607'
    : norm(row.line1) === norm('Carrera 7 ' + fixture.number + ' Oficina 607 Usaquen');
}

function matchesSaved(row, fixture) {
  return matchesAddress(row, fixture) && row.shippingAddress === fixture.shipping &&
    row.billingAddress === !fixture.shipping && row.visibleInAddressBook === true &&
    row.defaultAddress === false && !row.defaultShippingAddress && !row.defaultBillingAddress;
}

function checkoutOwnership(before, fixtures) {
  if (fixtures.shipping.street !== 'Carrera 7' || fixtures.billing.street !== 'Carrera 7' ||
      !/^113-\d{1,4}$/.test(fixtures.shipping.number) || !/^114-\d{1,4}$/.test(fixtures.billing.number)) {
    throw Error('CO_EPP_CHECKOUT_FIXTURE_REQUIRED');
  }
  const shipping = { ...fixtures.shipping, shipping: true };
  const billing = { ...fixtures.billing, shipping: false };
  const changed = { ...shipping, number: '113-' + ((Number(shipping.number.slice(4)) + 1) % 10000) };
  const baseline = contracts.addresses(before);
  if (baseline.some(row => [shipping, billing, changed].some(fixture => matchesAddress(row, fixture)))) {
    throw Error('BLOCKED: CO_EPP_ADDRESS_FIXTURE_COLLISION');
  }
  let ids;
  let editing = false;
  return {
    shipping, billing, changed,
    matches(row, fixture) {
      if (ids && row.id !== ids[fixture.shipping ? 0 : 1]) return false;
      return matchesSaved(row, fixture) || (editing && fixture.shipping && matchesSaved(row, changed));
    },
    pin(rows) {
      if (ids || rows.length !== 2 || rows[0].id === rows[1].id ||
          rows.some((row, index) => !/^[A-Za-z0-9_-]+$/.test(row.id || '') ||
            baseline.some(old => old.id === row.id) || !matchesSaved(row, index ? billing : shipping))) {
        throw Error('CO_EPP_OWNED_PAIR_REQUIRED');
      }
      ids = rows.map(row => row.id);
    },
    startEdit() {
      if (!ids || editing) throw Error('CO_EPP_EDIT_ONCE_ONLY');
      editing = true;
    },
    persisted(payload) {
      if (!editing) return false;
      const rows = contracts.addresses(payload);
      const relevant = rows.filter(row => [shipping, billing, changed].some(fixture => matchesAddress(row, fixture)));
      return relevant.length === 2 && matchesSaved(relevant.find(row => row.id === ids[0]), changed) &&
        matchesSaved(relevant.find(row => row.id === ids[1]), billing);
    },
  };
}

function editGuard(id) {
  let used = false;
  return request => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return true;
    const url = new URL(request.url());
    if (used || !['PUT', 'PATCH'].includes(request.method()) || !/^[A-Za-z0-9_-]+$/.test(id) ||
        url.origin + url.pathname !== api + 'addresses/' + id) return false;
    used = true;
    return true;
  };
}

async function editShipping(page, reads, ownership, id, verifyOwner) {
  const form = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] app-customer-address-v2');
  const mode = form.locator('input[name="addressOptionShipping"][value="SAVED_ADDRESS"]');
  await expect(mode).toHaveCount(1);
  if (!await mode.isChecked()) {
    await mode.locator('xpath=ancestor::mat-radio-button[1]').getByText(/Mis direcciones|Direcci[oó]n guardada/i).click();
  }
  await expect(mode).toBeChecked();
  const radio = page.locator('input[type="radio"][value="' + id + '"]');
  const card = form.locator('app-address-list-v2 .address-box').filter({ has: radio });
  const original = new RegExp('\\b' + ownership.shipping.number + '\\b');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(original);
  const selected = card.locator(radio);
  if (!await selected.isChecked()) await selected.locator('xpath=ancestor::mat-radio-button[1]').click();
  await expect(selected).toBeChecked();
  await card.locator('.saved-address__actions a.actions__edit:visible').filter({ hasText: /Editar/i }).click();
  for (const [name, value] of [['regionIso', 'Bogota, D.C.'], ['town', 'BOGOTA, D.C.'], ['line2_a', 'Carrera'], ['line1', 'Oficina']]) {
    await expect(form.locator('mat-select[name="' + name + '"]:visible')).toContainText(value);
  }
  for (const [name, value] of [['line2_b', '7'], ['line2_d', 'Usaquen'], ['apartment', '607']]) {
    await expect(form.locator('input[name="' + name + '"]:visible')).toHaveValue(value);
  }
  const number = form.locator('input[name="line2_c"]:visible');
  await expect(number).toHaveValue(new RegExp('^#?\\s*' + ownership.shipping.number + '$'));
  await number.fill(ownership.changed.number);
  await expect(number).toHaveValue(new RegExp('^#?\\s*' + ownership.changed.number + '$'));
  const save = form.getByRole('button', { name: /^Guardar(?: cambios| direcci[oó]n)?$/i });
  await expect(save).toBeEnabled();
  assertStep(page.url(), reads, 'DELIVERY');
  await verifyOwner();
  ownership.startEdit();
  const allowed = editGuard(id);
  const protect = route => allowed(route.request()) ? route.fallback() : route.abort('blockedbyclient');
  const scope = '**/users/current/addresses**';
  await page.route(scope, protect);
  try {
    await save.click();
    await expect(card).toContainText(new RegExp('\\b' + ownership.changed.number + '\\b'));
    await expect(card).not.toContainText(original);
    await expect.poll(async () => ownership.persisted(await reads.read('addresses')),
      { timeout: 30000, message: 'Edited CO shipping and unchanged billing must retain both owned IDs' }).toBe(true);
  } finally { await page.unroute(scope, protect); }
}

async function saveAndEdit(page, reads, fixtures, ops) {
  contracts.requireProfileWrite();
  assertStep(page.url(), reads, 'DELIVERY');
  await ops.verifyOwner();
  const before = await reads.read('addresses');
  const ownership = checkoutOwnership(before, fixtures);
  const session = ownedAddressSession(page, reads, before, [ownership.shipping, ownership.billing], ownership.matches);
  let failure;
  try {
    await ops.fill(fixtures);
    assertStep(page.url(), reads, 'DELIVERY');
    await ops.verifyOwner();
    await ops.continueToPayment();
    assertStep(page.url(), reads, 'PAYMENT');
    await ops.verifyOwner();
    const saved = await session.proveSaved();
    ownership.pin(saved);
    const cart = await reads.read('cart');
    if (!matchesAddress(cart.deliveryAddress, ownership.shipping) || !matchesAddress(cart.billingAddress, ownership.billing)) {
      throw Error('CO_EPP_CHECKOUT_DESTINATIONS_UNPROVEN');
    }
    await ops.proveDestination(cart.deliveryAddress);
    await expect(page.locator('.address-details__billing-address')).toContainText(ownership.billing.number);
    await ops.reopen();
    assertStep(page.url(), reads, 'DELIVERY');
    await ops.verifyOwner();
    await editShipping(page, reads, ownership, saved[0].id, ops.verifyOwner);
  } catch (error) { failure = error; throw error; }
  finally {
    try { await ops.verifyOwner(); await session.cleanup(); }
    catch (cleanup) {
      if (failure) throw new AggregateError([failure, cleanup], 'CO_EPP_EDIT_AND_ADDRESS_CLEANUP_FAILED');
      throw cleanup;
    }
  }
}

module.exports = { entry, assertScope, assertStep, checkoutOwnership, editGuard, saveAndEdit };
