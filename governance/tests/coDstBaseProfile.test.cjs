const test = require('node:test');
const assert = require('node:assert/strict');
const profile = require('../../utils/dstBaseProfile.cjs');
const { getCoQstConfig } = require('../../config/markets/co');
const info = { title:'SAM-24876 Add/edit/delete addresses' };
const env = { TEST_MARKET:'CO', TEST_STORE:'BASE_STORE', TEST_SUITE:'DST', DST_ENVIRONMENT:'S2', ALLOW_PROFILE_WRITE:'1' };
const cfg = getCoQstConfig({ CO_QST_ENVIRONMENT:'S2' });
const baseline = [{ id:'previous', line1:'1000', line2:'Other', defaultAddress:true }];
const item = { street:'QA AUTOMATION ABCDEF', number:'1000' };
const created = { line1:item.number, line2:item.street, shippingAddress:true, defaultAddress:false };

test('CO Base accepts only its direct staging profile and verified FIRST identity', () => {
  const scope = profile.profileScope(cfg, info, 'primary', env);
  assert.equal(scope.route, 'https://stg2.shop.samsung.com/co/mypage/profile-setting');
  assert.equal(scope.endpoint, 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/users/current/addresses');
  for (const change of [{ ALLOW_PROFILE_WRITE:'0' }, { ALLOW_PAYMENT_SUBMIT:'1' }, { ALLOW_ORDER_SUBMIT:'1' },
    { TEST_STORE:'EPP' }, { TEST_MARKET:'MX' }, { DST_ENVIRONMENT:'S1' }]) {
    assert.throws(() => profile.profileScope(cfg, info, 'primary', { ...env, ...change }));
  }
  assert.throws(() => profile.profileScope(cfg, info, 'second', env));
  assert.throws(() => profile.profileScope(cfg, { ...info, retry:1 }, 'primary', env));
  const expected = profile.expectedIdentity('CO', { CO_SAMSUNG_EMAIL:'qa@example.test' });
  const user = { uid:'test', email:'QA@example.test' };
  assert.ok(profile.isOwner(user, expected));
  for (const change of [{ uid:'anonymous' }, { uid:' ' }, { type:'guest' }, { email:'another@example.test' }, { guest:true }, { anonymous:true }]) {
    assert.equal(profile.isOwner({ ...user, ...change }, expected), false);
  }
});

test('CO Base address writes bind the new ID, marker, phase and exact endpoint', () => {
  const { endpoint } = profile.profileScope(cfg, info, 'primary', env);
  const permit = profile.writePermit(endpoint, baseline);
  const path = endpoint + '/new';
  assert.equal(permit.allow('POST', endpoint, created), false);
  permit.arm('create', undefined, item);
  assert.equal(permit.allow('POST', endpoint, { ...created, id:'previous' }), false);
  assert.equal(permit.allow('POST', endpoint, { ...created, defaultAddress:true }), false);
  assert.equal(permit.allow('POST', endpoint, { ...created, shippingAddress:undefined }), false);
  assert.equal(permit.creationSent(), false);
  assert.equal(permit.allow('POST', endpoint, created), true);
  assert.equal(permit.creationSent(), true);
  assert.equal(permit.allow('POST', endpoint, created), false);
  assert.throws(() => permit.arm('edit', 'previous', item));
  permit.arm('edit', 'new', item);
  const editing = { ...created, id:'new' };
  assert.equal(permit.allow('PATCH', path.replace('/co/', '/mx/'), editing), false);
  assert.equal(permit.allow('PATCH', endpoint + '/previous', editing), false);
  assert.equal(permit.allow('PATCH', path, { ...editing, line2:'different' }), false);
  assert.equal(permit.allow('PATCH', path, { ...editing, addressId:'previous' }), false);
  assert.equal(permit.allow('PATCH', path, created), false);
  assert.equal(permit.allow('PUT', path, editing), false);
  assert.equal(permit.allow('PATCH', path, editing), true);
  assert.throws(() => permit.arm('delete', 'other'));
  permit.arm('delete', 'new');
  assert.equal(permit.allow('DELETE', endpoint + '/previous'), false);
  assert.equal(permit.allow('DELETE', path), true);
  assert.ok(permit.deletionSent());
  assert.equal(permit.allow('DELETE', path), false);
});
