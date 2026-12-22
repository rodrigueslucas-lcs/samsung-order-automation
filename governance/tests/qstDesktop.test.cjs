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

test('native desktop keeps the initial client size and every layout check', () => {
  const nativeViewport = { width:1440, height:765 };
  const data = { ...clean, ...nativeViewport };
  assert.deepEqual(problems('home', data, { nativeViewport }), []);
  assert.deepEqual(problems('home', data), ['viewport']);
  for (const patch of [{ height:764 }, { width:1439 }, { overflow:true }, { copyright:false },
    { broken:[1] }, { stretched:[2] }, { largestGap:766 }]) {
    assert.ok(problems('pdp', { ...data, ...patch }, { nativeViewport }).length);
  }
  assert.deepEqual(problems('home', { ...clean, width:390 }, { nativeViewport:{ width:390,height:900 } }), ['viewport']);
  assert.ok(problems('home', data, { nativeViewport, mobile:true }).includes('viewport'));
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

test('CO S2 checkout reports 1x1 body beacons separately while real image defects still fail', () => {
  const body = { innerText: '' };
  const beacon = {
    complete: true, currentSrc: 'https://tracking.linksegurohike.com/pixel?private=value',
    parentElement: body, alt: '', title: '', className: '', naturalWidth: 0, naturalHeight: 0,
    checkVisibility: () => true, getBoundingClientRect: () => ({ left:0, right:1, width:1, height:1 }),
  };
  const fixture = {
    document: { body, images:[beacon], documentElement:{ scrollWidth:390, clientWidth:390 }, querySelectorAll: () => [] },
    window: { location:{ origin:'https://stg2.shop.samsung.com', pathname:'/co/checkout/one' } },
    navigator:{ maxTouchPoints:1 }, innerWidth:390, innerHeight:844,
    getComputedStyle: () => ({}), performance: { getEntriesByName: () => [] },
  };
  const inspect = () => require('node:vm').runInNewContext('(' + inspectLayout.toString() + ')()', fixture);
  const result = inspect();
  assert.deepEqual(problems('payment', result, { mobile:true }), []);
  assert.deepEqual(JSON.parse(JSON.stringify(result.telemetryPixels)), [{ complete:true, loaded:false }]);
  assert.doesNotMatch(JSON.stringify(result), /linksegurohike|private/);
  for (const change of [{ parentElement:{} }, { alt:'Product' }, { className:'product' }, { title:'Product' },
    { currentSrc:'https://tracking.linksegurohike.com.example/pixel' },
    { getBoundingClientRect: () => ({ left:0, right:16, width:16, height:16 }) }]) {
    fixture.document.images = [beacon, { ...beacon, ...change }];
    assert.deepEqual(problems('payment', inspect(), { mobile:true }), ['broken images']);
  }
  fixture.document.images = [beacon];
  fixture.window.location.pathname = '/co/cart';
  assert.deepEqual(problems('cart', inspect(), { mobile:true }), ['broken images']);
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
