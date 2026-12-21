const test = require('node:test');
const assert = require('node:assert/strict');
const profile = require('../../utils/mxDstEppProfile.cjs');
const { getEppConfig } = require('../../config/markets/epp');
const { plan } = require('../../utils/samRunner.cjs');

const args = ['sam', 'SAM-25018', '--env=S2', '--headed'];
const config = getEppConfig('MX', { ENVIRONMENT: 'S2', MX_EPP_PROGRAM: 'pymesmx' });
const info = { title: 'SAM-25018 @dst @mx @epp' };
const endpoint = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pymesmx/users/current/addresses';

test('SAM-25018 binds only MX pymesmx FIRST with an explicit profile grant', () => {
  const { cases, env } = plan(args, { ALLOW_PROFILE_WRITE: '1', ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' });
  assert.deepEqual(cases.map(row => row.id), ['SAM-25018']);
  assert.equal(env.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(env.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(profile.assertScope(config, info, env), endpoint);
  for (const other of [{ authSlot: 'second' }, { environment: 'S1' }, { market: 'CO' },
    { program: 'co_epp_agre' }, { apiSite: 'mx' }, { rootUrl: new URL('https://stg2.shop.samsung.com/mx/') }]) {
    assert.throws(() => profile.assertScope({ ...config, ...other }, info, env));
  }
  for (const other of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-24965 @dst' }]) {
    assert.throws(() => profile.assertScope(config, { ...info, ...other }, env));
  }
  assert.throws(() => profile.assertScope(config, info, plan(args, {}).env));
  assert.equal(plan(['sam','SAM-25018','--env=S2','--list'], { ALLOW_PROFILE_WRITE: '1' }).env.ALLOW_PROFILE_WRITE, '0');
});

test('pymesmx profile changes exactly one non-default shipping record and restores originals', () => {
  const baseline = [{ id: 'original', line1: '1', line2: 'Original', shippingAddress: true, defaultAddress: true }];
  const created = { street: 'QA AUTOMATION ABCDEF', number: '1000' };
  const edited = { street: 'QA AUTOMATION GHIJKL', number: '1001' };
  const row = item => ({ shippingAddress: true, defaultAddress: false, line1: item.number, line2: item.street });
  for (const records of [[], [{ id: 'none' }], [{ id: 'billing', defaultAddress: true, shippingAddress: false }]]) {
    assert.throws(() => profile.writePermit(endpoint, records), /EXISTING_SHIPPING_REQUIRED/);
  }
  const noDefault = Array.from({ length: 97 }, (_, i) => ({ id: String(i), shippingAddress: true, defaultAddress: false }));
  assert.doesNotThrow(() => profile.writePermit(endpoint, noDefault));
  assert.throws(() => profile.verifyState(noDefault, [{ ...noDefault[0], defaultAddress: true }, ...noDefault.slice(1)]));
  for (const value of [undefined, null, true, 'false', 0]) {
    assert.equal(profile.matchesWrite('POST', endpoint, endpoint, { ...row(created), defaultAddress: value }, created), false);
    assert.equal(profile.matchesWrite('POST', endpoint, endpoint, { ...row(created), defaultShippingAddress: value }, created), false);
  }
  const permit = profile.writePermit(endpoint, baseline);
  permit.arm('create');
  assert.ok(profile.matchesWrite('POST', endpoint, endpoint, row(created), created));
  assert.ok(permit.allow('POST', endpoint));
  assert.equal(permit.allow('POST', endpoint), false);
  const id = profile.verifyState(baseline, [...baseline, { id: 'new', ...row(created) }], created);
  assert.throws(() => permit.arm('edit', 'original'));
  permit.arm('edit', id);
  const body = { id, ...row(edited) };
  const patch = payload => profile.matchesWrite('PATCH', endpoint, endpoint + '/' + id, payload, edited);
  for (const other of [{ id: 'original' }, { addressId: 'original' }, { defaultAddress: true },
    { billingAddress: true }, { shippingAddress: false }, { line2: 'Another' }]) {
    assert.equal(patch({ ...body, ...other }), false);
  }
  assert.ok(patch(body));
  assert.ok(permit.allow('PATCH', endpoint + '/' + id));
  assert.equal(profile.verifyState(baseline, [...baseline, body], edited, id), id);
  permit.arm('delete', id);
  assert.equal(permit.allow('DELETE', endpoint + '/original'), false);
  assert.ok(permit.allow('DELETE', endpoint + '/' + id));
  assert.equal(permit.allow('DELETE', endpoint + '/' + id), false);
  assert.throws(() => profile.verifyState(baseline, []));
  assert.throws(() => profile.verifyState(baseline, [...baseline, body]));
  profile.verifyState(baseline, baseline);
});

test('only the owned address DELETE crosses the independent MX context guard once', () => {
  const accepted = new WeakSet();
  const permit = profile.writePermit(endpoint, [{ id:'other', shippingAddress:true, defaultAddress:false }], accepted);
  const request = id => ({ method: () => 'DELETE', url: () => endpoint + '/' + id });
  permit.arm('create');
  assert.ok(permit.allow('POST', endpoint));
  permit.arm('edit', 'owned');
  assert.ok(permit.allow('PATCH', endpoint + '/owned'));
  permit.arm('delete', 'owned');
  const other = request('other'), owned = request('owned');
  assert.equal(permit.allow('DELETE', other.url(), other), false);
  assert.equal(permit.allow('DELETE', owned.url(), other), false);
  assert.equal(accepted.delete(other), false);
  assert.ok(permit.allow('DELETE', owned.url(), owned));
  assert.equal(accepted.delete(request('owned')), false);
  assert.equal(accepted.delete(owned), true);
  assert.equal(accepted.delete(owned), false);
  assert.equal(permit.allow('DELETE', owned.url(), owned), false);
});
