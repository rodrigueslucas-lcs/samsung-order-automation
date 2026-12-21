const test = require('node:test');
const assert = require('node:assert/strict');
const { mxEppSwitch } = require('../../flows/mx/dstEppSwitch.cjs');
const entry = { id:'SAM-25043', market:'MX', store:'EPP', action:'switch' };
const config = { market:'MX', environment:'S2', program:'pymesmx' };
const standard = { postalCode:'01000', street:'Avenida Revolucion', exteriorNumber:'1000' };

test('pymesmx uses the existing unsaved QA variant only for the identical MX checkout fixture', async () => {
  const saved = { line1:'1000', line2:'Avenida Revolucion' };
  let fixture = standard;
  const ops = mxEppSwitch(config, entry, {
    selectDstSavedAddress: async () => saved,
    dstShippingFixture: () => fixture,
    hasFixture: (row, candidate) => row.line2 === candidate.street,
  });
  assert.equal(await ops.selectDstSavedAddress(), saved);
  const next = ops.dstShippingFixture();
  assert.match(next.street, /^QA AUTOMATION MX QST \d+$/);
  assert.equal(next.postalCode, standard.postalCode);
  assert.equal(next.exteriorNumber, standard.exteriorNumber);
  assert.equal(saved.line2, standard.street);
  for (fixture of [{ ...standard, street:'Other' }, { ...standard, postalCode:'00000' }]) {
    assert.equal(ops.dstShippingFixture(), fixture);
  }
});

test('no address substitution outside the approved pymesmx S2 switch', () => {
  for (const change of [{id:'SAM-25036'}, {action:'saved'}, {market:'PE'}, {store:'BASE_STORE'}]) {
    assert.deepEqual(mxEppSwitch(config, { ...entry, ...change }, {}), {});
  }
  for (const change of [{environment:'S1'}, {program:'other'}, {market:'PE'}]) {
    assert.deepEqual(mxEppSwitch({ ...config, ...change }, entry, {}), {});
  }
});
