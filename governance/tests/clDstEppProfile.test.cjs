const test = require('node:test');
const assert = require('node:assert/strict');
const contract = require('../../utils/clDstEppProfile.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');

const config = { market: 'CL', environment: 'S2', program: 'alianzas', authSlot: 'primary',
  rootUrl: new URL(contract.root) };
const info = { title: 'SAM-24837 @dst', retry: 0 };
const env = { ALLOW_PROFILE_WRITE: '1', DST_ENVIRONMENT: 'S2', TEST_MARKET: 'CL', TEST_STORE: 'EPP', TEST_SUITE: 'DST' };
const endpoint = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/alianzas/users/current/addresses';

test('CL Alianzas profile requires first QA account, S2 and an explicit profile-only opt-in', () => {
  assert.equal(contract.assertScope(config, info, env), endpoint);
  for (const change of [{ ALLOW_PROFILE_WRITE: '0' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' },
    { TEST_STORE: 'BASE_STORE' }, { DST_ENVIRONMENT: 'S1' }, { TEST_MARKET: 'CO' }]) {
    assert.throws(() => contract.assertScope(config, info, { ...env, ...change }));
  }
  for (const change of [{ authSlot: 'second' }, { apiSite: 'cl' }, { program: 'colaboradores' },
    { environment: 'S1' }, { rootUrl: new URL('https://stg2.shop.samsung.com/cl/') }]) {
    assert.throws(() => contract.assertScope({ ...config, ...change }, info, env));
  }
  assert.throws(() => contract.assertScope(config, { ...info, retry: 1 }, env));
});

test('DST runner permits CL profile writes only outside discovery and with opt-in', () => {
  const args = ['CL', '--store', 'EPP', '--priority', 'P2', '--ids', 'SAM-24837'];
  const run = executionPlan(args, env);
  assert.equal(run.childEnv.ALLOW_PROFILE_WRITE, '1');
  assert.equal(run.childEnv.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(run.childEnv.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(executionPlan([...args, '--list'], env).childEnv.ALLOW_PROFILE_WRITE, '0');
  assert.equal(executionPlan(args, { ...env, ALLOW_PROFILE_WRITE: '0' }).childEnv.ALLOW_PROFILE_WRITE, '0');
});

test('CL profile guard permits one native mutation and refuses another origin, cart, market or address ID', () => {
  const guard = contract.writePermit(endpoint);
  assert.equal(guard.allow('POST', endpoint), false);
  guard.arm('create');
  assert.equal(guard.allow('POST', endpoint.replace('alianzas', 'cl')), false);
  assert.equal(guard.allow('POST', endpoint.replace('s2-', 's1-')), false);
  assert.equal(guard.allow('POST', endpoint.replace('addresses', 'carts')), false);
  assert.equal(guard.allow('POST', endpoint + '?lang=es_CL'), true);
  assert.equal(guard.allow('POST', endpoint), false);
  assert.throws(() => guard.arm('edit', '../x'));
  guard.arm('edit', 'new');
  assert.equal(guard.allow('PUT', endpoint + '/old'), false);
  assert.equal(guard.allow('PATCH', endpoint + '/new'), true);
  guard.arm('delete', 'new');
  assert.equal(guard.allow('DELETE', endpoint + '/old'), false);
  assert.equal(guard.allow('DELETE', endpoint + '/new'), true);
  assert.equal(guard.deletionSent(), true);
  assert.equal(guard.allow('DELETE', endpoint + '/new'), false);
  assert.throws(() => guard.arm('delete', 'new'));
});

test('CL Alianzas requires a unique new ID, exact marker and house number, and preserves existing defaults', () => {
  const baseline = [{ id: 'old', line1: '100', line2: 'QA AUTOMATION ABCDEF', defaultAddress: true }];
  const fixture = { street: 'QA AUTOMATION QWERTY', number: '123' };
  const row = { id: 'new', line1: '123', line2: fixture.street };
  assert.equal(contract.verifyState(baseline, [...baseline, row], fixture), 'new');
  const updated = { street: 'QA AUTOMATION ZZZZZZ', number: '124' };
  const changed = { ...row, line1: '124', line2: updated.street };
  assert.equal(contract.verifyState(baseline, [...baseline, changed], updated, 'new'), 'new');
  for (const changes of [{ id: 'other' }, { line1: '123' }, { line2: updated.street + 'D' }]) {
    assert.throws(() => contract.verifyState(baseline, [...baseline, { ...changed, ...changes }], updated, 'new'));
  }
  assert.throws(() => contract.verifyState(baseline, [...baseline, row, changed], updated, 'new'));
  assert.throws(() => contract.verifyState(baseline, [...baseline, row]));
  assert.throws(() => contract.verifyState(baseline, [{ ...baseline[0], defaultAddress: false }]));
  assert.throws(() => contract.verifyState(baseline, []));
  contract.verifyState(baseline, structuredClone(baseline));
});
