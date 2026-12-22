const test = require('node:test');
const assert = require('node:assert/strict');
const { addressScope } = require('../../utils/dstAddressContracts.cjs');
const { ownedAddressSession } = require('../../utils/dstOwnedAddressWrites.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const edit = require('../../flows/pe/checkoutSavedEdit.cjs');

const root = 'https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/';
const config = {
  market: 'PE', program: 'pe_membership_vip', authSlot: 'primary', environment: 'S2',
  rootUrl: new URL(root), cartUrl: new URL('cart', root), sku: 'TEST', pdpUrl: new URL('p/TEST', root),
};
const info = { title: 'SAM-25128 @dst @pe @epp @p2' };
const env = {
  ALLOW_PROFILE_WRITE: '1', TEST_MARKET: 'PE', TEST_SUITE: 'DST', TEST_STORE: 'EPP',
  DST_PRIORITY: 'P2', ENVIRONMENT: 'S2', DST_ENVIRONMENT: 'S2', ALLOW_PAYMENT_SUBMIT: '0',
  ALLOW_ORDER_SUBMIT: '0', ALLOW_REWARDS_REDEEM: '0',
};
const scope = addressScope(config, { market: 'PE', store: 'EPP' });
const membership = { config, info, verifyOwner: async () => {} };
const delivery = new URL('checkout/one?step=CHECKOUT_STEP_DELIVERY', root);

test('SAM-25128 resolves to exactly one EPP spec and discovery cannot enable profile writes', () => {
  const directId = 'SAM-25128';
  const args = ['PE', '--store', 'EPP', '--priority', 'P2', '--ids', directId];
  const plan = executionPlan(args, { DST_ENVIRONMENT: 'S2', ALLOW_PROFILE_WRITE: '1' }, { directId });
  assert.equal(plan.cases.length, 1);
  assert.equal(plan.cases[0].spec, 'tests/markets/pe/dst/epp/checkout-edit.spec.js');
  assert.equal(plan.cases[0].writesProfile, true);
  assert.equal(plan.submit, false);
  edit.assertMembershipScope(config, info, plan.childEnv);
  const list = executionPlan([...args, '--list'], env, { directId });
  assert.equal(list.childEnv.ALLOW_PROFILE_WRITE, '0');
  assert.throws(() => edit.assertMembershipScope(config, info, list.childEnv), /PROFILE_WRITE/);
});

test('SAM-25128 requires explicit PE profile permission without financial or repeat execution', () => {
  edit.assertMembershipScope(config, info, env);
  for (const override of [{ ALLOW_PROFILE_WRITE: undefined }, { ALLOW_PROFILE_WRITE: '0' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_REWARDS_REDEEM: '1' },
    { ALLOW_CRONJOB_RUN: '1' }, { DST_DIRECT_ORDER_ID: 'other' }, { TEST_STORE: 'BASE_STORE' },
    { TEST_SUITE: 'QST' }, { TEST_MARKET: 'CL' }, { DST_PRIORITY: 'P1' }, { DST_ENVIRONMENT: 'S1' }]) {
    assert.throws(() => edit.assertMembershipScope(config, info, { ...env, ...override }), /PROFILE_WRITE|SCOPE_REQUIRED/);
  }
  for (const override of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-25084 @qst' }]) {
    assert.throws(() => edit.assertMembershipScope(config, { ...info, ...override }, env), /SCOPE_REQUIRED/);
  }
  for (const override of [{ environment: 'S1' }, { authSlot: 'second' }, { program: 'other' }, { apiSite: 'pe' },
    { cartUrl: new URL('/pe/cart', root) }, { sku: 'OTHER' }, { pdpUrl: null }]) {
    assert.throws(() => edit.assertMembershipScope({ ...config, ...override }, info, env), /SCOPE_REQUIRED|PRODUCT_REQUIRED/);
  }
});

test('Base Store and Membership VIP reject each other’s Delivery route and native API', () => {
  const base = addressScope({ environment: 'S2', baseUrl: new URL('/pe/', root) }, { market: 'PE', store: 'BASE_STORE' });
  const baseUrl = new URL('checkout/one?step=CHECKOUT_STEP_DELIVERY', base.root);
  edit.assertDelivery(baseUrl, base);
  edit.assertDelivery(delivery, scope, membership, env);
  assert.throws(() => edit.assertDelivery(delivery, scope), /DELIVERY_SCOPE/);
  assert.throws(() => edit.assertDelivery(baseUrl, base, membership, env), /DELIVERY_REQUIRED/);
  assert.throws(() => edit.assertDelivery(baseUrl, scope, membership, env), /DELIVERY_REQUIRED/);
  assert.throws(() => edit.assertDelivery(delivery, { ...scope, api: base.api }, membership, env), /DELIVERY_REQUIRED/);
  assert.throws(() => edit.assertDelivery(delivery, scope, { config, info }, env), /DELIVERY_REQUIRED/);
  assert.throws(() => edit.assertDelivery(new URL('checkout/one?step=CHECKOUT_STEP_PAYMENT', root),
    scope, membership, env), /DELIVERY_SCOPE/);
});

test('Membership VIP cleanup uses the original scoped ID after both lines change', async () => {
  const fixture = { street: 'QA AUTOMATION TEST', number: '297', department: 'Lima', province: 'Lima', district: 'Ancón' };
  const changed = { ...fixture, street: fixture.street + ' B', number: '298' };
  const saved = { id: 'new', line1: fixture.street, line2: fixture.number, region: { name: 'Lima' }, town: 'Lima', district: 'Ancon',
    shippingAddress: true, billingAddress: false, visibleInAddressBook: true };
  const baseline = [{ ...saved, id: 'previous', line1: 'Existing' }];
  let rows = [...baseline, saved];
  const removed = [];
  const reads = {
    scope, read: async () => rows,
    addressRequest: () => ({ method: () => 'GET', url: () => scope.api + 'addresses', allHeaders: async () => ({}) }),
  };
  const page = { context: () => ({ request: { delete: async url => {
    removed.push(url);
    rows = baseline;
    return { ok: () => true };
  } } }) };
  const owner = edit.ownership(baseline, fixture, changed);
  const session = ownedAddressSession(page, reads, baseline, [fixture], owner.owns, env);
  owner.pin((await session.proveSaved())[0]);
  owner.allowEdit();
  rows = [...baseline, { ...saved, line1: changed.street, line2: changed.number }];
  assert.equal(owner.persisted(rows), true);
  await session.cleanup();
  assert.deepEqual(removed, [scope.api + 'addresses/new']);
});
