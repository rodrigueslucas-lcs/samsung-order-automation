const {test} = require('node:test');
const assert = require('node:assert/strict');
const {desktopJourney, problems} = require('../../flows/smb/qstDesktop.cjs');

const clean = {
  width:1440, height:900, images:1, broken:[], stretched:[], footer:1, copyright:true,
  overflow:false, residue:false, clipped:0, largestGap:200, visibleElements:10
};

test('all seven observed pages require a clean desktop layout', () => {
  for (const stage of ['home','pdp','cart','guest','contact','delivery','payment']) {
    assert.deepEqual(problems(stage, clean), []);
    for (const invalid of [{broken:[9]}, {stretched:[0]}, {copyright:false}, {width:390}, {height:1},
      {overflow:true}, {clipped:1}, {residue:true}, {largestGap:901}]) {
      assert.ok(problems(stage, {...clean, ...invalid}).length, stage + JSON.stringify(invalid));
    }
  }
  for (const stage of ['home','pdp','cart']) {
    assert.deepEqual(problems(stage,{...clean,images:0}), ['missing images']);
  }
});

test('the mobile contract checks native touch and device dimensions separately', () => {
  const mobile = {...clean,width:390,height:844,touch:true,copyright:false};
  assert.deepEqual(problems('pdp', mobile, {mobile:true}), []);
  assert.deepEqual(problems('pdp', {...mobile,touch:false}, {mobile:true}), ['touch']);
  assert.deepEqual(problems('pdp', {...mobile,overflow:true}, {mobile:true}), ['viewport']);
  assert.ok(problems('pdp', mobile).length);
});

test('an unobserved journey never passes', () => {
  assert.throws(() => desktopJourney().verify(), /toEqual/);
});
