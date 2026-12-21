const test = require('node:test');
const assert = require('node:assert/strict');
const profile = require('../../utils/coDstEppProfile.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { getEppConfig } = require('../../config/markets/epp');

const config = getEppConfig('CO', { ENVIRONMENT: 'S2' });
const info = { title: 'SAM-24927 @dst' };
const env = { TEST_MARKET: 'CO', TEST_STORE: 'EPP', TEST_SUITE: 'DST', DST_ENVIRONMENT: 'S2', ALLOW_PROFILE_WRITE: '1' };
const endpoint = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co_epp_agre/users/current/addresses';
const previous = [{ id: 'existing', line1: '1', line2: 'Original', defaultAddress: true }];
const created = { street: 'QA AUTOMATION ABCDEF', number: '1000' };
const edited = { street: 'QA AUTOMATION GHIJKL', number: '1001' };
const address = item => ({ line1: item.number, line2: item.street, shippingAddress: true, defaultAddress: false });

test('SAM-24927 requires CO S2 primary EPP programme and a profile-only grant', () => {
  assert.equal(profile.assertScope(config, info, env), endpoint);
  for (const change of [{ ALLOW_PROFILE_WRITE: '0' }, { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' },
    { TEST_STORE: 'BASE_STORE' }, { TEST_SUITE: 'QST' }, { TEST_MARKET: 'CL' }, { DST_ENVIRONMENT: 'S1' }]) {
    assert.throws(() => profile.assertScope(config, info, { ...env, ...change }));
  }
  for (const change of [{ authSlot: 'second' }, { apiSite: 'co' }, { program: 'alianzas' },
    { environment: 'S1' }, { rootUrl: new URL('https://stg2.shop.samsung.com/co/') }]) {
    assert.throws(() => profile.assertScope({ ...config, ...change }, info, env));
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-24876 @dst' }]) {
    assert.throws(() => profile.assertScope(config, { ...info, ...change }, env));
  }
});

test('CO EPP discovery never grants address changes, and profile execution cannot authorize orders', () => {
  const args = ['CO', '--store', 'EPP', '--priority', 'P2', '--ids', 'SAM-24927'];
  for (const [options, grant, allowed] of [[['--list'], '1', '0'], [[], '0', '0'], [[], '1', '1']]) {
    const { childEnv, cases } = executionPlan([...args, ...options], {
      DST_ENVIRONMENT: 'S2', ALLOW_PROFILE_WRITE: grant, ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1',
    });
    assert.deepEqual(cases.map(row => row.id), ['SAM-24927']);
    assert.equal(childEnv.ALLOW_PROFILE_WRITE, allowed);
    assert.equal(childEnv.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(childEnv.ALLOW_PAYMENT_SUBMIT, '0');
  }
});

test('CO EPP binds the outgoing non-default shipping form to its own marker and edit ID', () => {
  const body = address(created);
  const valid = (payload, fixture = created) => profile.matchesWrite('POST', endpoint, endpoint, payload, fixture);
  assert.equal(valid(body), true);
  assert.equal(valid(body, null), false);
  for (const change of [{ id: 'existing' }, { addressId: 'existing' }, { line1: '1001' }, { line2: 'Original' },
    { shippingAddress: false }, { billingAddress: true }, { defaultAddress: true }, { defaultShippingAddress: true }]) {
    assert.equal(valid({ ...body, ...change }), false);
  }
  const path = endpoint + '/new';
  const patch = { ...address(edited), id: 'new' };
  assert.equal(profile.matchesWrite('PATCH', endpoint, path, patch, edited), true);
  for (const [method, url, data] of [['PUT', path, patch], ['PATCH', endpoint + '/existing', patch],
    ['PATCH', path.replace('co_epp_agre', 'co'), patch], ['PATCH', path, { ...patch, addressId: 'existing' }]]) {
    assert.equal(profile.matchesWrite(method, endpoint, url, data, edited), false);
  }
});

test('CO EPP requires create, edit and single delete on the assigned ID and exact baseline restoration', () => {
  const permit = profile.writePermit(endpoint, previous);
  permit.arm('create');
  assert.equal(permit.allow('POST', endpoint), true);
  assert.equal(permit.allow('POST', endpoint), false);
  const read = (item, id = 'new') => [...previous, { id, ...address(item) }];
  const id = profile.verifyState(previous, read(created), created);
  assert.equal(id, 'new');
  assert.throws(() => permit.arm('edit', 'existing'));
  permit.arm('edit', id);
  assert.equal(permit.allow('PATCH', endpoint + '/existing'), false);
  assert.equal(permit.allow('PATCH', endpoint + '/new'), true);
  assert.throws(() => profile.verifyState(previous, read(edited, 'different'), edited, id));
  assert.equal(profile.verifyState(previous, read(edited), edited, id), id);
  assert.throws(() => permit.arm('delete', 'different'));
  permit.arm('delete', id);
  assert.equal(permit.allow('DELETE', endpoint + '/existing'), false);
  assert.equal(permit.allow('DELETE', endpoint + '/new'), true);
  assert.equal(permit.allow('DELETE', endpoint + '/new'), false);
  assert.throws(() => profile.verifyState(previous, read(edited)));
  assert.throws(() => profile.verifyState(previous, [{ ...previous[0], phone: 'changed' }]));
  profile.verifyState(previous, structuredClone(previous));
});
