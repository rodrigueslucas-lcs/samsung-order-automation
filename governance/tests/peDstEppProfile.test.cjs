const test = require('node:test');
const assert = require('node:assert/strict');
const contract = require('../../utils/peDstEppProfile.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');

const config = { market: 'PE', environment: 'S2', program: 'pe_membership_vip', authSlot: 'primary',
  rootUrl: new URL('https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/') };
const info = { title: 'SAM-25110 @dst', retry: 0 };
const env = { ALLOW_PROFILE_WRITE: '1', DST_ENVIRONMENT: 'S2', TEST_MARKET: 'PE', TEST_STORE: 'EPP', TEST_SUITE: 'DST' };
const endpoint = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe_membership_vip/users/current/addresses';

test('PE profile requires explicit opt-in, primary VIP identity, exact official case and staging scope', () => {
  assert.equal(contract.assertScope(config, info, env), endpoint);
  for (const change of [{ ALLOW_PROFILE_WRITE: '0' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' },
    { TEST_STORE: 'BASE_STORE' }, { DST_ENVIRONMENT: 'S1' }, { TEST_MARKET: 'CL' }, { TEST_SUITE: 'QST' }]) {
    assert.throws(() => contract.assertScope(config, info, { ...env, ...change }));
  }
  for (const change of [{ authSlot: 'second' }, { apiSite: 'pe' }, { program: 'alianzas' }, { market: 'CL' },
    { environment: 'S1' }, { rootUrl: new URL('https://stg2.shop.samsung.com/pe/') }]) {
    assert.throws(() => contract.assertScope({ ...config, ...change }, info, env));
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-25056 @qst' }]) {
    assert.throws(() => contract.assertScope(config, { ...info, ...change }, env));
  }
});

test('PE profile runner disallows financial writes and suppresses profile authorization during discovery', () => {
  const args = ['PE', '--store', 'EPP', '--priority', 'P2', '--ids', 'SAM-25110'];
  const run = executionPlan(args, env);
  assert.equal(run.childEnv.ALLOW_PROFILE_WRITE, '1');
  assert.equal(run.childEnv.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(run.childEnv.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(executionPlan([...args, '--list'], env).childEnv.ALLOW_PROFILE_WRITE, '0');
  assert.equal(executionPlan(args, { ...env, ALLOW_PROFILE_WRITE: '0' }).childEnv.ALLOW_PROFILE_WRITE, '0');
});

test('PE profile can mutate only a new ID in create, edit, delete order and stops at first DELETE', () => {
  const permit = contract.writePermit(endpoint, [{ id: 'old' }]);
  assert.throws(() => permit.arm('edit', 'new'));
  permit.arm('create');
  assert.equal(permit.allow('POST', endpoint.replace('pe_membership_vip', 'pe')), false);
  assert.equal(permit.allow('POST', endpoint + '?lang=es_PE'), true);
  assert.throws(() => permit.arm('create'));
  assert.throws(() => permit.arm('edit', 'old'));
  assert.throws(() => permit.arm('edit', '../old'));
  permit.arm('edit', 'new');
  assert.equal(permit.allow('PATCH', endpoint + '/old'), false);
  assert.equal(permit.allow('PUT', endpoint + '/new'), true);
  assert.throws(() => permit.arm('delete', 'other'));
  permit.arm('delete', 'new');
  assert.equal(permit.allow('DELETE', endpoint + '/old'), false);
  assert.equal(permit.allow('DELETE', endpoint + '/new'), true);
  assert.equal(permit.deletionSent(), true);
  assert.equal(permit.allow('DELETE', endpoint + '/new'), false);
});

test('PE persisted address requires one new ID, both exact field values and complete baseline restoration', () => {
  const before = [{ id: 'a', line1: 'Original', line2: '1', defaultShippingAddress: true }];
  const fixture = { street: 'QA AUTOMATION ABCDEF', number: '297' };
  const row = { id: 'b', line1: fixture.street, line2: fixture.number };
  const id = contract.verifyState(before, [...before, row], fixture);
  assert.equal(id, 'b');
  const edited = { street: 'QA AUTOMATION QWERTY', number: '298' };
  const updated = { ...row, line1: edited.street, line2: edited.number };
  assert.equal(contract.verifyState(before, [...before, updated], edited, id), id);
  for (const change of [{ id: 'a' }, { id: 'c' }, { line2: '297' }, { line1: edited.street + 'D' }]) {
    assert.throws(() => contract.verifyState(before, [...before, { ...updated, ...change }], edited, id));
  }
  assert.throws(() => contract.verifyState(before, [...before, updated, { ...row, id: 'c' }], edited, id));
  assert.throws(() => contract.verifyState(before, [{ ...before[0], defaultShippingAddress: false }]));
  assert.throws(() => contract.verifyState(before, [...before, updated]));
  contract.verifyState(before, structuredClone(before));
});
