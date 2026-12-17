const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { problems, desktopJourney } = require('../../flows/smb/qstDesktop.cjs');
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
