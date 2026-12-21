const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { getEppConfig } = require('../../config/markets/epp');
const contracts = require('../../utils/dstAddressContracts.cjs');
const edit = require('../../flows/co/dstEppCheckoutEdit.cjs');

const config = getEppConfig('CO', { ENVIRONMENT: 'S2', CO_EPP_PROGRAM: 'co_epp_agre' });
const reads = { scope: contracts.addressScope(config, edit.entry) };
const info = { title: 'SAM-24943 Add/Edit saved/new address on checkout page', retry: 0, repeatEachIndex: 0 };
const fixtures = {
  shipping: { street: 'Carrera 7', number: '113-1' },
  billing: { street: 'Carrera 7', number: '114-1' },
};
function row(id, number, shipping) {
  return { id, shippingAddress: shipping, billingAddress: !shipping, defaultAddress: false,
    visibleInAddressBook: true, town: 'BOGOTA, D.C.',
    ...(shipping ? { line1: 'Oficina', line2: 'Carrera 7 # ' + number + ' -Usaquen', apartment: '607' }
      : { line1: 'Carrera 7 #' + number + ', Oficina 607, Usaquen' }) };
}
const original = row('shipping', '113-1', true);
const changed = row('shipping', '113-2', true);
const billing = row('billing', '114-1', false);

test('SAM-24943 targets a single CO EPP spec and requires explicit profile access without financial rights', () => {
  const args = ['sam', 'SAM-24943', '--env=S2'];
  const run = plan(args, { ALLOW_PROFILE_WRITE: '1', ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' });
  assert.equal(run.cases.length, 1);
  assert.equal(run.cases[0].spec, 'tests/markets/co/dst/epp/checkout-edit.spec.js');
  assert.equal(run.env.ALLOW_PROFILE_WRITE, '1');
  edit.assertScope(config, info, run.env);
  for (const env of [plan(args, {}).env, plan([...args, '--list'], { ALLOW_PROFILE_WRITE: '1' }).env]) {
    assert.throws(() => edit.assertScope(config, info, env), /PROFILE_WRITE/);
  }
  for (const patch of [{ TEST_STORE: 'BASE_STORE' }, { TEST_MARKET: 'CL' }, { TEST_SUITE: 'QST' },
    { DST_PRIORITY: 'P1' }, { ENVIRONMENT: 'S1' }, { DST_DIRECT_ORDER_ID: 'other' },
    { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_REWARDS_REDEEM: '1' }]) {
    assert.throws(() => edit.assertScope(config, info, { ...run.env, ...patch }), /SCOPE_REQUIRED/);
  }
  for (const patch of [{ authSlot: 'second' }, { environment: 'S1' }, { program: 'alianzas_co' },
    { rootUrl: new URL('/co/', config.rootUrl) }, { apiSite: 'co' }, { sku: 'OTHER' }]) {
    assert.throws(() => edit.assertScope({ ...config, ...patch }, info, run.env), /SCOPE_REQUIRED/);
  }
  for (const patch of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-24945 Other' }]) {
    assert.throws(() => edit.assertScope(config, { ...info, ...patch }, run.env), /SCOPE_REQUIRED/);
  }
});

test('CO checkout step and native reads must stay in co_epp_agre', () => {
  const url = config.rootUrl.href + 'checkout/one?step=CHECKOUT_STEP_DELIVERY';
  edit.assertStep(url, reads, 'DELIVERY');
  for (const value of [url.replace('stg2.', ''), url.replaceAll('co_epp_agre', 'other'),
    url + '&step=other', url.replace('DELIVERY', 'PAYMENT')]) {
    assert.throws(() => edit.assertStep(value, reads, 'DELIVERY'), /STEP_REQUIRED/);
  }
  assert.throws(() => edit.assertStep(url, { scope: { api: reads.scope.api.replace('co_epp_agre', 'co') } }, 'DELIVERY'));
});

test('CO exact role, town, street, suburb and apartment prevent ownership by substring or default status', () => {
  const own = edit.checkoutOwnership([], fixtures);
  assert.ok(own.matches(original, own.shipping));
  assert.ok(own.matches(billing, own.billing));
  assert.ok(!own.matches(row('other', '113-10', true), own.shipping));
  for (const patch of [{ apartment: '608' }, { line1: 'Casa' }, { line2: 'Carrera 7 #113-1' },
    { town: 'Other' }, { shippingAddress: false }, { billingAddress: true }, { defaultAddress: true },
    { defaultShippingAddress: true }, { visibleInAddressBook: false }]) {
    assert.ok(!own.matches({ ...original, ...patch }, own.shipping));
  }
  for (const old of [original, changed, billing]) assert.throws(() => edit.checkoutOwnership([old], fixtures), /COLLISION/);
  assert.throws(() => edit.checkoutOwnership([{ id: original.id }], fixtures).pin([original, billing]), /PAIR_REQUIRED/);
  assert.throws(() => own.pin([original, { ...billing, id: original.id }]), /PAIR_REQUIRED/);
});

test('CO in-place edit preserves the exact shipping ID and billing pair through cleanup', () => {
  const own = edit.checkoutOwnership([], fixtures);
  assert.throws(() => own.startEdit(), /EDIT_ONCE/);
  own.pin([original, billing]);
  assert.ok(!own.matches(changed, own.shipping));
  own.startEdit();
  assert.throws(() => own.startEdit(), /EDIT_ONCE/);
  assert.ok(own.matches(changed, own.shipping));
  assert.ok(!own.matches({ ...changed, id: 'foreign' }, own.shipping));
  assert.ok(own.persisted({ addresses: [changed, billing] }));
  for (const rows of [[original, billing], [changed], [changed, { ...billing, id: 'replacement' }],
    [changed, billing, { ...original, id: 'copy' }], [{ ...changed, id: 'other' }, billing]]) {
    assert.equal(own.persisted(rows), false);
  }
});

test('only one shipping update can reach the native address endpoint', () => {
  const url = reads.scope.api + 'addresses/shipping';
  const guard = edit.editGuard('shipping');
  const request = (method, target = url) => ({ method: () => method, url: () => target });
  assert.ok(guard(request('GET')));
  for (const bad of [request('DELETE'), request('POST'), request('PUT', url + '/suffix'),
    request('PATCH', url.replace('co_epp_agre', 'co')), request('PUT', url.replace('shipping', 'billing'))]) {
    assert.ok(!guard(bad));
  }
  assert.ok(guard(request('PATCH')));
  assert.ok(!guard(request('PUT')));
});
