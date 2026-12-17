const {test} = require('node:test');
const assert = require('node:assert/strict');
const {desktopJourney, inspectLayout, problems} = require('../../flows/smb/qstDesktop.cjs');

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

test('broken images preserve failing indices and only disclose browser-visible status, never resource names', () => {
  const image = (source, complete = true) => ({
    complete, currentSrc: source, src: source, getAttribute: () => source,
    naturalWidth: 0, naturalHeight: 0, checkVisibility: () => true,
    getBoundingClientRect: () => ({ left:0, right:10, width:10, height:10 }),
  });
  const images = [image(''), image('waiting', false), image('opaque'), image('not-found'), image('bad-format')];
  const fixture = {
    document: { images, body:{ innerText:'' }, documentElement:{ scrollWidth:390, clientWidth:390 }, querySelectorAll: () => [] },
    window: {}, navigator: { maxTouchPoints:1 }, innerWidth:390, innerHeight:844,
    getComputedStyle: () => ({}),
    performance: { getEntriesByName: source => [
      { initiatorType:'img', responseStatus:source === 'not-found' ? 404 : source === 'bad-format' ? 200 : 0 },
      { initiatorType:'fetch', responseStatus:500 },
    ] },
  };
  const result = require('node:vm').runInNewContext('(' + inspectLayout.toString() + ')()', fixture);
  assert.deepEqual(Array.from(result.broken), [0,1,2,3,4]);
  assert.deepEqual(JSON.parse(JSON.stringify(result.imageFailures)), [
    {index:0, reason:'missing-source', status:null},
    {index:1, reason:'pending', status:null},
    {index:2, reason:'unusable-image', status:null},
    {index:3, reason:'http-error', status:404},
    {index:4, reason:'unusable-image', status:200},
  ]);
  assert.deepEqual(problems('pdp', result, {mobile:true}), ['broken images']);
});
