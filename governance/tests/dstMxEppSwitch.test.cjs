const test = require('node:test');
const assert = require('node:assert/strict');
const { mxEppSwitch } = require('../../flows/mx/dstEppSwitch.cjs');
const entry = { id:'SAM-25043', market:'MX', store:'EPP', action:'switch' };
const config = { market:'MX', environment:'S2', program:'pymesmx' };
const standard = { postalCode:'01000', street:'Avenida Revolucion', exteriorNumber:'1000' };

test('only the native address Edit is used when delivery also has an Edit', async () => {
  const { chromium } = require('@playwright/test');
  const cfg = require('../../config/markets/epp').getEppConfig('MX', { ENVIRONMENT:'S2', MX_EPP_PROGRAM:'pymesmx' });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route('**/*', route => route.fulfill({ contentType:'text/html', body:
      '<section data-activestepname="CHECKOUT_STEP_DELIVERY">' +
      '<div>Delivery<a class="actions__edit" href="?step=WRONG">Editar</a></div>' +
      '<div><span class="address-details__delivery-address">Address</span>' +
      '<a class="actions__edit" href="?step=CHECKOUT_STEP_DELIVERY">Editar</a></div></section>' }));
    await page.goto(cfg.rootUrl.href + 'checkout/one?step=CHECKOUT_STEP_PAYMENT');
    await mxEppSwitch(cfg, entry, {}).editDstDelivery(page);
    assert.equal(new URL(page.url()).searchParams.get('step'), 'CHECKOUT_STEP_DELIVERY');
  } finally { await browser.close(); }
});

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
