const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { matches, ownership, editGuard } = require('../../flows/pe/checkoutSavedEdit.cjs');
const { ownedAddressSession } = require('../../utils/dstOwnedAddressWrites.cjs');

const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/';
const original = { street: 'QA AUTOMATION TEST', number: '297', department: 'Lima', province: 'Lima', district: 'Ancón' };
const changed = { ...original, street: original.street + ' B', number: '298' };
const saved = { id: 'owned', line1: original.street, line2: original.number, region: { name: 'Lima' }, town: 'Lima', district: 'Ancon',
  shippingAddress: true, billingAddress: false, visibleInAddressBook: true };
const updated = { ...saved, line1: changed.street, line2: changed.number };
const previous = { ...saved, id: 'existing', line1: 'Existing' };

test('SAM-25084 requires registered checkout and explicit contact before address changes', () => {
  const spec = readFileSync(require.resolve('../../tests/markets/pe/qst/base-store/profile-destructive.spec.js'), 'utf8');
  const body = spec.slice(spec.indexOf('test("SAM-25084'));
  assert.match(body, /validateAuthenticatedSession[\s\S]*PE_EMPTY_ACCOUNT_CART_REQUIRED[\s\S]*proceedToAuthenticatedCheckout[\s\S]*fillCustomerData[\s\S]*saveAndEdit/);
  assert.doesNotMatch(body, /clearPeCart|placeOrder|submitPayment/);
});

test('PE requires two address lines and all three exact location values', () => {
  assert.equal(matches(saved, original), true);
  for (const delta of [{ line1: changed.street }, { line2: changed.number }, { region: null },
    { town: '' }, { district: 'Other' }]) assert.equal(matches({ ...saved, ...delta }, original), false);
});

test('PE rejects pre-existing, replaced, duplicate and partially edited addresses', () => {
  for (const row of [saved, updated]) assert.throws(() => ownership([row], original, changed), /MARKER_EXISTS/);
  const owner = ownership([previous], original, changed);
  assert.throws(() => owner.allowEdit(), /EDIT_SCOPE/);
  for (const id of ['existing', '../other']) assert.throws(() => owner.pin({ ...saved, id }), /NEW_ADDRESS/);
  owner.pin(saved);
  assert.equal(owner.owns(updated), false);
  assert.equal(owner.persisted([previous, saved]), true);
  owner.allowEdit();
  assert.throws(() => owner.allowEdit(), /EDIT_SCOPE/);
  assert.equal(owner.persisted([previous, updated]), true);
  for (const rows of [[saved], [{ ...updated, id: 'other' }], [updated, { ...saved, id: 'extra' }],
    [{ ...updated, line2: saved.line2 }], [{ ...updated, line1: saved.line1 }]]) {
    assert.equal(owner.persisted(rows), false);
  }
});

test('PE refuses a billing-only marker, role drift or a hidden address even with all five values unchanged', () => {
  const owner = ownership([previous], original, changed);
  for (const delta of [{ shippingAddress: false, billingAddress: true }, { billingAddress: true },
    { shippingAddress: undefined }, { visibleInAddressBook: false }]) {
    assert.throws(() => owner.pin({ ...saved, ...delta }), /NEW_ADDRESS_REQUIRED/);
  }
  owner.pin(saved);
  assert.equal(owner.persisted([{ ...saved, billingAddress: true }]), false);
  owner.allowEdit();
  assert.equal(owner.persisted([{ ...updated, shippingAddress: false, billingAddress: true }]), false);
});

test('PE refuses cleanup when only a billing copy or a mirrored pair has the QA marker', async () => {
  const billing = { ...saved, id: 'billing', shippingAddress: false, billingAddress: true };
  for (const newlySeen of [[billing], [saved, billing]]) {
    const owner = ownership([previous], original, changed);
    const reads = { scope: { api }, read: async () => [previous, ...newlySeen],
      addressRequest: () => ({ method: () => 'GET', url: () => api + 'addresses', allHeaders: async () => ({}) }) };
    let deletes = 0;
    const page = { context: () => ({ request: { delete: async () => {
      deletes += 1;
      return { ok: () => false };
    } } }) };
    const session = ownedAddressSession(page, reads, [previous], [original], owner.owns,
      { ALLOW_PROFILE_WRITE: '1' }, { timeoutMs: 200 });
    await assert.rejects(session.cleanup(), /ADDRESS_ROLE_UNPROVEN/);
    assert.equal(deletes, 0);
  }
});

test('PE allows one update of the new ID only', () => {
  const guard = editGuard(api + 'addresses', saved.id);
  const submit = (method, path) => guard({
    request: () => ({ method: () => method, url: () => api + 'addresses' + path }),
    abort: () => false, fallback: () => true,
  });
  assert.equal(submit('GET', ''), true);
  assert.equal(submit('POST', ''), false);
  assert.equal(submit('PATCH', '/existing'), false);
  assert.equal(submit('DELETE', '/owned'), false);
  assert.equal(submit('PUT', '/owned?lang=es_PE'), true);
  assert.equal(submit('PATCH', '/owned'), false);
});

test('PE cleanup handles interrupted saves, edits and rejected DELETE without retry', async () => {
  for (const state of ['interrupted', 'edited', 'rejected', 'drift']) {
    const owner = ownership([previous], original, changed);
    let current = [previous, saved];
    const removed = [];
    const reads = { scope: { api }, read: async () => current,
      addressRequest: () => ({ method: () => 'GET', url: () => api + 'addresses', allHeaders: async () => ({}) }) };
    const page = { context: () => ({ request: { delete: async url => {
      removed.push(url);
      if (state !== 'rejected') current = [previous];
      return { ok: () => state !== 'rejected' };
    } } }) };
    const session = ownedAddressSession(page, reads, [previous], [original], owner.owns, { ALLOW_PROFILE_WRITE: '1' });
    if (state !== 'interrupted') {
      owner.pin((await session.proveSaved())[0]);
      owner.allowEdit();
      current = [previous, state === 'drift' ? { ...updated, district: 'Other' } : updated];
    }
    if (state === 'rejected') await assert.rejects(session.cleanup(), /CLEANUP_REJECTED/);
    else if (state === 'drift') await assert.rejects(session.cleanup(), /CHANGED_OWNER/);
    else await session.cleanup();
    assert.deepEqual(removed, state === 'drift' ? [] : [api + 'addresses/owned']);
    assert.deepEqual(current[0], previous);
  }
});
