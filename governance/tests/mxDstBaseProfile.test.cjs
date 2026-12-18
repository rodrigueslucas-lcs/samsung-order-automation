const test = require('node:test');
const assert = require('node:assert/strict');
const profile = require('../../utils/dstBaseProfile.cjs');
const { getMxConfig } = require('../../utils/mxConfig');

test('MX profile requires the direct S2 profile route, FIRST, matching ID and no replay', () => {
  const env = { TEST_MARKET:'MX', TEST_STORE:'BASE_STORE', TEST_SUITE:'DST', DST_ENVIRONMENT:'S2', ALLOW_PROFILE_WRITE:'1' };
  const cfg = getMxConfig({ MX_QST_ENVIRONMENT:'S2' });
  const info = { title:'SAM-24965 Add/edit/delete addresses' };
  assert.equal(profile.profileScope(cfg, info, 'primary', env).route, 'https://stg2.shop.samsung.com/mx/mypage/profile-setting');
  assert.throws(() => profile.profileScope(cfg, info, 'second', env));
  assert.throws(() => profile.profileScope(cfg, { title:'SAM-24876 Add/edit/delete addresses' }, 'primary', env));
  assert.throws(() => profile.profileScope(cfg, { ...info, repeatEachIndex:1 }, 'primary', env));
  assert.throws(() => profile.profileScope(getMxConfig({ MX_QST_ENVIRONMENT:'S1' }), info, 'primary', env));
});

test('MX profile cleanup can remove only the unique newly created row and must preserve the baseline', () => {
  const first = { street:'QA AUTOMATION ABCDEF', number:'1000' };
  const second = { street:'QA AUTOMATION UVWXYZ', number:'1001' };
  const old = { id:'existing', line1:'other', line2:'other', defaultAddress:true };
  const added = { id:'new', line1:first.number, line2:first.street };
  const updated = { ...added, line1:second.number, line2:second.street };
  const id = profile.verifyState([old], [old, added], first);
  assert.equal(id, 'new');
  assert.equal(profile.verifyState([old], [updated, old], second, id), id);
  for (const delta of [{ id:'unrelated' }, { defaultShippingAddress:true }, { billingAddress:true }, { line2:'other' }]) {
    assert.throws(() => profile.verifyState([old], [old, { ...updated, ...delta }], second, id));
  }
  assert.throws(() => profile.verifyState([old], [old, updated, { ...updated, id:'second' }], second));
  assert.throws(() => profile.verifyState([old], [{ ...old, defaultAddress:false }]));
  assert.throws(() => profile.verifyState([old], [old, updated]));
  assert.doesNotThrow(() => profile.verifyState([old], [old]));
});
