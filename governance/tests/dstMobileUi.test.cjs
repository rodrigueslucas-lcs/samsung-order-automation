const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { problems, desktopJourney, inspectLayout } = require('../../flows/smb/qstDesktop.cjs');
const matrix = require('../dst-static-expansion.json').cases;

test('the four mobile UI exports point to their own guest execution', () => {
  for (const [market, id] of Object.entries({ CL: 'SAM-24834', PE: 'SAM-25107', CO: 'SAM-24924', MX: 'SAM-25015' })) {
    const entries = matrix.filter(row => row.id === id);
    assert.equal(entries.length, 1);
    const [entry] = entries;
    assert.equal(entry.kind, 'mobile-ui');
    assert.equal(entry.store, 'BASE_STORE');
    assert.equal(entry.market, market);
    assert.equal(entry.priority, 'P2');
    const spec = fs.readFileSync(entry.spec, 'utf8');
    assert.ok(spec.includes("runDstMobileUi(browser, info, '" + market + "', '" + id + "')"));
  }
});

test('mobile layout requires touch, viewport, rendered images and unclipped copy', () => {
  const base = { width: 390, height: 844, touch: true, images: 1, broken: [], stretched: [], largestGap: 0 };
  const check = fields => problems('pdp', { ...base, ...fields }, { mobile: true });
  assert.deepEqual(check({}), []);
  for (const fields of [{touch:false}, {images:0}, {width:1440}, {overflow:true}, {clipped:1},
    {broken:[0]}, {stretched:[0]}, {largestGap:900}, {residue:true}]) {
    assert.ok(check(fields).length, JSON.stringify(fields));
  }
  assert.throws(() => desktopJourney(null, null, null, { mobile: true }).verify());
});

test('mobile overflow and stretched image evidence keeps geometry without private content', () => {
  const box = right => ({
    tagName:'DIV', className:'private-class', checkVisibility:() => true,
    getBoundingClientRect:() => ({ left:24, top:160, width:right - 24, height:50, right }),
  });
  const image = { ...box(144), tagName:'IMG', complete:true, naturalWidth:100, naturalHeight:100,
    clientWidth:120, clientHeight:50, currentSrc:'https://private.example/photo' };
  const children = [image, box(1000), box(424)];
  const body = { children, innerText:'private-customer' };
  for (const child of children) child.parentElement = body;
  const fixture = {
    document:{ images:[image], body, documentElement:{ scrollWidth:424, clientWidth:390 },
      querySelectorAll:selector => selector === 'body *' ? children : [] },
    innerWidth:390, innerHeight:844, navigator:{ maxTouchPoints:1 }, window:{ scrollX:0, scrollY:90 },
    getComputedStyle:() => ({ objectFit:'fill', paddingTop:'0', paddingBottom:'0', paddingLeft:'2px', paddingRight:'2px' }),
  };
  const result = require('node:vm').runInNewContext('(' + inspectLayout.toString() + ')()', fixture);
  const data = JSON.parse(JSON.stringify(result));
  assert.deepEqual(data.overflowBoxes, [{ tag:'DIV', path:[3], left:24, top:250, width:400, height:50 }]);
  assert.deepEqual(data.imageDistortions, [{ index:0, naturalWidth:100, naturalHeight:100, width:116, height:50 }]);
  assert.deepEqual(data.stretched, [0]);
  assert.doesNotMatch(JSON.stringify(result), /private/);
  assert.deepEqual(problems('pdp', data, { mobile:true }), ['viewport', 'distorted images']);
});
