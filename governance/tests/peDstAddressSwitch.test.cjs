const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium, expect } = require('@playwright/test');
const contracts = require('../../utils/dstAddressContracts.cjs');
const source = fs.readFileSync('flows/pe/dstAddressSwitch.js', 'utf8')
  .replace(/^import [^;]+;\r?\n/gm, '').replace(/export (?=(?:async )?function)/g, '');
const { matchesPeDestination, editPeDestination, ensurePeRequiredTerms } = vm.runInNewContext(
  source + '\n({ matchesPeDestination, editPeDestination, ensurePeRequiredTerms })', { expect, contracts });

test('PE address switching distinguishes the same street and number across districts', () => {
  const fixture = { street: 'QA Street', number: '1', department: 'Región', province: 'Province', district: 'First' };
  const row = { line1: 'QA Street', line2: '1', region: { name: 'REGION' }, town: 'Province', district: 'First' };
  assert.equal(matchesPeDestination(row, fixture), true);
  for (const change of [{ line1: 'QA Street extension' }, { line2: '10' }, { district: 'Second' },
    { town: 'Other' }, { region: { name: 'Another' } }]) {
    assert.equal(matchesPeDestination({ ...row, ...change }, fixture), false);
  }
  assert.throws(() => matchesPeDestination({ ...row, district: null }, fixture), /UNPROVEN/);
});

test('PE Edit uses only the address action regardless of shipment count or position', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    const action = name => '<div class="delivery-item-actions"><a class="actions__edit" href="#' + name + '">Editar</a></div>';
    const shipment = '<div class="delivery-item-wrapper">' + action('shipment') + '</div>';
    const address = '<div class="address-details"><span class="address-details__delivery-address">QA</span>' +
      action('CHECKOUT_STEP_DELIVERY') + '</div>';
    for (const contents of [address + shipment, shipment + address + shipment, shipment.repeat(3) + address]) {
      await page.setContent('<section data-activestepname="CHECKOUT_STEP_DELIVERY">' + contents + '</section>');
      await page.evaluate(() => { location.hash = 'CHECKOUT_STEP_PAYMENT'; });
      await editPeDestination(page);
      assert.equal(new URL(page.url()).hash, '#CHECKOUT_STEP_DELIVERY');
    }
    await page.setContent('<label><input type="checkbox">Declaro que he leído los Términos y Condiciones</label>' +
      '<label><input type="checkbox">Autorizo el tratamiento de mis datos</label>');
    await ensurePeRequiredTerms(page);
    await ensurePeRequiredTerms(page);
    assert.equal(await page.getByRole('checkbox', { name: /declaro/i }).isChecked(), true);
    assert.equal(await page.getByRole('checkbox', { name: /autorizo/i }).isChecked(), false);
  } finally { await browser.close(); }
});
