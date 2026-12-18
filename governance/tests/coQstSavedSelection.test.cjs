const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {chromium,expect}=require('@playwright/test');
const {selectDistinctSavedAddress,editSavedDestination,selectHomeDeliveryGroups}=require('../../utils/coQstSavedSelection.cjs');
const api='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/users/current/';
const same={id:'SAVED-SAME',line1:'Carrera 7',line2:'113-43'},other={id:'SAVED-OTHER',line1:'Existing QA Street',line2:'200'},fixture={street:'Carrera 7',number:'113-43'};
async function context(){const browser=await chromium.launch({headless:true}),page=await browser.newPage();await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({body:'<html></html>',contentType:'text/html'}));await page.goto('https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_DELIVERY');return{browser,page}}
const html=(rows)=>'<section data-activestepname="CHECKOUT_STEP_DELIVERY"><app-customer-address-v2><app-address-list-v2>'+rows.map(r=>`<mat-radio-button onclick="this.querySelector('input').checked=true"><input type="radio" name="saved" value="${r.id}" ${r.disabled?'disabled':''}>${r.text||[r.line1,r.line2].join(' ')}</mat-radio-button>`).join('')+'</app-address-list-v2></app-customer-address-v2></section>';
test('CO selects an existing distinct saved row only when native identity/text match and keeps the approved new fixture',async()=>{
 const{browser,page}=await context();try{await page.setContent(html([same,other]));let reads=0;
 const result=await selectDistinctSavedAddress(page,{scope:{api},read:async()=>{reads++;return{addresses:[same,other]}}},fixture,async()=>same);
 assert.equal(result,other);assert.equal(reads,1);assert.equal(await page.locator('input[value="SAVED-OTHER"]').isChecked(),true);assert.equal(fixture.number,'113-43');
 assert.equal(await selectDistinctSavedAddress(page,{scope:{api},read:async()=>{throw Error('UNNECESSARY_READ')}},fixture,async()=>other),other);
 }finally{await browser.close()}
});
test('missing distinct mass, disabled rows, text mismatch and duplicate native IDs cannot select a substitute',async()=>{
 const{browser,page}=await context();try{for(const rows of [[same],[same,{...other,disabled:true}],[same,{...other,text:'Different native address'}],[same,other,other]]){
 await page.setContent(html(rows));await assert.rejects(selectDistinctSavedAddress(page,{scope:{api},read:async()=>({addresses:[same,other]})},fixture,async()=>same),/DISTINCT_SAVED_DESTINATION_REQUIRED|NATIVE_SAVED_IDS_AMBIGUOUS/);
 assert.equal(await page.locator('input:checked').count(),0);
 }}finally{await browser.close()}
});
test('CO selection rejects cross-market API identity before any saved address action',async()=>{
 const{browser,page}=await context();try{await assert.rejects(selectDistinctSavedAddress(page,{scope:{api:api.replace('/co/','/pe/')}},fixture,()=>{throw Error('MUST_NOT_SELECT')}),/SCOPE_REQUIRED/)}finally{await browser.close()}
});
test('CO native address Edit excludes all carrier groups and unrelated profile Edit, rejecting ambiguous address controls',async()=>{
 const{browser,page}=await context();try{
 await page.goto('https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_PAYMENT');
 const address='<div class="address-details"><div class="delivery-item-actions"><a class="actions__edit" onclick="history.pushState({},\'\',\'?step=CHECKOUT_STEP_DELIVERY\')">Editar</a></div></div>';
 const carrier='<div class="delivery-item-container"><div class="delivery-item-wrapper"><div class="delivery-item-actions"><a class="actions__edit">Editar</a></div></div></div>';
 await page.setContent('<a class="actions__edit">Profile Edit</a><section data-activestepname="CHECKOUT_STEP_DELIVERY">'+address+carrier+carrier+'</section>');
 await editSavedDestination(page);assert.match(page.url(),/step=CHECKOUT_STEP_DELIVERY/);
 await page.goto('https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_PAYMENT');await page.setContent('<section data-activestepname="CHECKOUT_STEP_DELIVERY">'+address+address+'</section>');
 await assert.rejects(editSavedDestination(page));
 }finally{await browser.close()}
});
const mode=(group,label)=>`<ul class="delivery_list"><li><div class="delivery-mode-tab" onclick="this.querySelector('input').checked=true;this.classList.add('selected-mode')"><input type="radio" name="group${group}delivery_mode_option"><span class="delivery-mode-name-text">${label}</span></div></li></ul>`;
test('CO selects every native Home-delivery group, including regular delivery when Eco is not offered for that group',async()=>{
 const{browser,page}=await context();try{await page.setContent('<section data-activestepname="CHECKOUT_STEP_DELIVERY">'+mode(0,'Eco Renueva')+mode(1,'Eco Renueva')+mode(2,'Envío regular')+'</section>');
 const result=await selectHomeDeliveryGroups(page,page.locator('section'),async(p,option)=>option.click());
 assert.equal(result.groups,3);assert.equal(await page.locator('input:checked').count(),3);
 }finally{await browser.close()}
});
test('CO S2 mobile can opt into same-day home shipping, never scheduled or pickup',async()=>{
 const { browser, page } = await context();
 try {
  const click = async (_, tab) => tab.click();
  const sameDay = mode(0,'Llega hoy a tu domicilio (Gratis)<br>Recibe tu producto en días hábiles<br>Gratis')
    .replace('delivery-mode-name-text', 'mobile-copy');
  const schedule = mode(0,'Agenda tu envío (Gratis)');
  await page.setContent('<section>'+schedule.replace('</ul>',sameDay.replace('<ul class="delivery_list">',''))+'</section>');
  const delivery = page.locator('section');
  await assert.rejects(selectHomeDeliveryGroups(page,delivery,click),/NATIVE_HOME_DELIVERY_REQUIRED/);
  await selectHomeDeliveryGroups(page,delivery,click,{allowSameDay:true});
  assert.equal(await delivery.locator('input').first().isChecked(),false);
  assert.equal(await delivery.locator('input').last().isChecked(),true);
  for(const offer of [schedule, mode(0,'Recoge hoy en tienda'),mode(0,'Recoge: Llega hoy a tu domicilio (Gratis)'),sameDay.replace('type="radio"','disabled type="radio"')]) {
   await page.setContent('<section>'+offer+'</section>');
   await assert.rejects(selectHomeDeliveryGroups(page,delivery,click,{allowSameDay:true}),/NATIVE_HOME_DELIVERY_REQUIRED/);
  }
 } finally { await browser.close(); }
});
test('CO cannot continue with duplicate groups, unavailable Home delivery or a UI-only selected class without a checked radio',async()=>{
 const{browser,page}=await context();try{
 for(const content of [mode(0,'Eco Renueva')+mode(0,'Eco Renueva'),mode(0,'Recoger en tienda')]){await page.setContent('<section>'+content+'</section>');await assert.rejects(selectHomeDeliveryGroups(page,page.locator('section'),async(p,option)=>option.click()))}
 await page.setContent('<section>'+mode(0,'Eco Renueva')+'</section>');await assert.rejects(selectHomeDeliveryGroups(page,page.locator('section'),async(p,option)=>option.evaluate(element=>element.classList.add('selected-mode'))));
 }finally{await browser.close()}
});
test('multiple eligible Home offers in one group remain valid; nested explanatory list items cannot impersonate an offer',async()=>{
 const{browser,page}=await context();try{
 const first=mode(0,'Envío regular mañana'),second=mode(0,'Envío regular próximo día');
 await page.setContent('<section>'+first.replace('</ul>',second.replace('<ul class="delivery_list">',''))+'</section>');
 const result=await selectHomeDeliveryGroups(page,page.locator('section'),async(p,l)=>l.click());assert.equal(result.groups,1);assert.equal(await page.locator('input:checked').count(),1);
 await page.setContent('<section><ul class="delivery_list"><li><div><span class="delivery-mode-name-text">Envío regular</span><ul><li>Envío regular</li></ul></div></li></ul></section>');
 await assert.rejects(selectHomeDeliveryGroups(page,page.locator('section'),async()=>{throw Error('MUST_NOT_CLICK')}));
 }finally{await browser.close()}
});
test('the real CO QST continuation preserves its default path; only explicit opt-in selects every group and proves Payment',async()=>{
 const{browser,page}=await context();try{
 const source=fs.readFileSync('tests/markets/co/qst/base-store/official-p1.spec.js','utf8'),start=source.indexOf('async function coContinueToPayment('),end=source.indexOf('async function coSelectSavedAddress(',start);let legacy=0;
 const run=vm.runInNewContext(source.slice(start,end)+'\ncoContinueToPayment;',{expect,coDismissReminder:async()=>{},coQstSavedSelection:{selectHomeDeliveryGroups},coClick:async(p,l)=>l.click(),coDeliveryTransition:{coPaymentPanelReady:async p=>new URL(p.url()).searchParams.get('step')==='CHECKOUT_STEP_PAYMENT'},coAdvanceDeliveryToPayment:async()=>{legacy++}});
 const native='<section><input type="checkbox" name="termsAndCondition"><input type="checkbox" name="termsAndCondition2">'+mode(0,'Eco Renueva')+mode(1,'Envío regular')+'<button onclick="history.pushState({},\'\',\'?step=CHECKOUT_STEP_PAYMENT\')">Continuar con el pago</button></section>';
 await page.setContent(native);await run(page,page.locator('section'));assert.equal(legacy,1);assert.equal(await page.locator('input[type="radio"]:checked').count(),0);
 await page.setContent(native);await run(page,page.locator('section'),{allHomeGroups:true});assert.equal(legacy,1);assert.equal(await page.locator('input[type="radio"]:checked').count(),2);assert.match(page.url(),/CHECKOUT_STEP_PAYMENT/);
 }finally{await browser.close()}
});
