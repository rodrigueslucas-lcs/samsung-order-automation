const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {chromium}=require('@playwright/test');
const source=fs.readFileSync('pages/MxCheckoutPage.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export default class MxCheckoutPage','class MxCheckoutPage');
const Checkout=vm.runInNewContext(source+'\nMxCheckoutPage;',{BasePage:class{},contactTransition:{}});
test('scheduled option accepts the observed Tooltip suffix and checks its external label-bound radio',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();
  await page.setContent('<input type="radio" id="group0mx-SCHEDULED" name="delivery_mode_option"><label for="group0mx-SCHEDULED"><div>Entrega Programada<span>Tooltip</span></div></label><input type="radio" id="unrelated" checked>');
  const checkout=Object.create(Checkout.prototype);checkout.page=page;
  await checkout.selectBoundDeliveryOption(/^Entrega Programada(?:\s*Tooltip)?$/i,'scheduled delivery');
  assert.equal(await page.locator('#group0mx-SCHEDULED').isChecked(),true);
  assert.equal(await page.locator('#unrelated').isChecked(),true);
 }finally{await browser.close();}
});
test('disabled, missing, duplicated or text label targets never select another input',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();const checkout=Object.create(Checkout.prototype);checkout.page=page;
  for(const input of ['<input id="target" type="radio" disabled>','', '<input id="target" type="text">','<input id="target" type="radio"><input id="target" type="radio">']){
   await page.setContent(input+'<label for="target"><div>Entrega Programada<span>Tooltip</span></div></label><input id="unrelated" type="radio" checked>');
   await assert.rejects(checkout.selectBoundDeliveryOption(/^Entrega Programada(?:\s*Tooltip)?$/i,'scheduled delivery'),/bound choice|disabled/);
   assert.equal(await page.locator('#unrelated').isChecked(),true);
  }
 }finally{await browser.close();}
});

test('saved shipping still needs an explicit fiscal No before continuing',async()=>{
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();
 await page.setContent('<input id="yes" type="radio" name="invoice"><label for="yes">Sí</label><input id="no" type="radio" name="invoice"><label for="no">No</label>');
 const checkout=Object.create(Checkout.prototype);checkout.page=page;await checkout.selectNoInvoice();
 assert.equal(await page.locator('#no').isChecked(),true);assert.equal(await page.locator('#yes').isChecked(),false);
 }finally{await browser.close();}
});
