const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium } = require('@playwright/test');

const source = fs.readFileSync('pages/MxCheckoutPage.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace('export default class', 'class');
const Checkout = vm.runInNewContext(source + '\nMxCheckoutPage;', {
  BasePage: class {}, contactTransition: {}, readiness: {}, URL,
});

test('MX EPP ignores only the inactive save control for one selected saved shipping address', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const checkout = Object.assign(Object.create(Checkout.prototype), {
      page, storefront: { market: 'MX', environment: 'S2', program: 'pymesmx' },
    });
    await page.setContent(
      '<section data-activestepname="CHECKOUT_STEP_DELIVERY">' +
      '<input type="radio" name="addressOptionShipping" value="SAVED_ADDRESS" checked>' +
      '<app-customer-address-v2><app-address-list-v2 style="display:block">' +
      '<input type="radio" id="row" checked></app-address-list-v2></app-customer-address-v2>' +
      '<input type="checkbox" name="saveInAddressBook" hidden disabled checked></section>');
    const save = page.locator('[name="saveInAddressBook"]');
    const reject = () => assert.rejects(checkout.preventEppAddressSave(), /cannot confirm/);
    await checkout.preventEppAddressSave();
    assert.equal(await save.isChecked(), true);
    checkout.storefront.environment = 'S1';
    await reject();
    checkout.storefront.environment = 'S2';
    await page.locator('#row').evaluate(el => { el.checked = false; });
    await reject();
    await page.locator('#row').check();
    await page.locator('[name="addressOptionShipping"]').evaluate(el => { el.value = 'NEW_ADDRESS'; });
    await reject();
    await save.evaluate(el => { el.hidden = false; });
    await reject();
    await save.evaluate(el => { el.disabled = false; });
    await checkout.preventEppAddressSave();
    assert.equal(await save.isChecked(), false);
  } finally {
    await browser.close();
  }
});

test('MX EPP forwards the selected address to the first payment transition for saved and switch', async () => {
  const journey = fs.readFileSync('flows/smb/dstAddressJourney.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/export (?=(?:async )?function)/g, '');
  const run = vm.runInNewContext(journey + '\nrunDstAddressJourney;', { URL });
  const saved = { postalCode:'12340' };
  for (const action of ['saved', 'switch']) {
    let actual;
    const adapters = {
      openDstDelivery:async()=>{}, selectDstSavedAddress:async()=>saved,
      continueDstPayment:async(_page,_config,_entry,opts)=>{actual = opts?.expectedDestination;},
      proveDstDestination:async()=>{throw Error('reached destination proof');},
    };
    await assert.rejects(run({}, {}, {market:'MX',store:'EPP',action}, {}, async()=>({}), adapters), /reached destination proof/);
    assert.equal(actual, saved);
  }
});
