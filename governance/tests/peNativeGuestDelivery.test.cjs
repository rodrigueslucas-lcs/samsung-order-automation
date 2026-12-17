const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const {chromium,expect}=require('@playwright/test');
const text=fs.readFileSync('flows/pe/storefrontCheckout.js','utf8');
const source=text.slice(text.indexOf('export async function preparePeGuestDelivery'),text.indexOf('export async function reachPeRegisteredDelivery')).replaceAll('export async','async');
async function run(code,{duplicate=false,disabled=false}={}){
 const browser=await chromium.launch({headless:true});const calls=[];
 try{
  const page=await browser.newPage();await page.setContent(`<label><input type="radio" name="group0delivery_mode_option" id="group0pe-NORMAL-0to1KG">Normal</label><label><input type="radio" name="group0delivery_mode_option" id="group0pe-NORMAL2-0to1KG" ${disabled?'disabled':''}>Alternative</label>${duplicate?'<label><input type="radio" name="group1delivery_mode_option" id="group1pe-NORMAL2-0to1KG">Another group</label>':''}`);
  const checkout={fillAddress:async()=>{},selectShippingMethod:async()=>calls.push('default-choice'),persistShippingSelection:async label=>{calls.push('persist');await label.click();},acceptTerms:async()=>{},continueToPayment:async()=>calls.push('continue')};
  const sandbox={test:{info:()=>({}),step:async(_,f)=>f()},expect:expect.configure({timeout:200}),testData:{address:{}},captureBusinessExchange:async(p,i,n,f)=>f(),reachPeGuestDelivery:async()=>({cart:{},checkout}),MarketPaymentPage:class{async validatePaymentPage(){calls.push('payment');}}};
  const action=vm.runInNewContext(source+'\nreachPeGuestPayment;',sandbox);
  let error;try{await action(page,{guestDeliveryModeCode:code});}catch(e){error=e;}
  return {calls,error,normalSelected:await page.locator('#group0pe-NORMAL-0to1KG').isChecked(),alternativeSelected:await page.locator('#group0pe-NORMAL2-0to1KG').isChecked()};
 }finally{await browser.close();}
}
test('explicit native alternative is persisted once and the first carrier is not selected',async()=>{const r=await run('pe-NORMAL2-0to1KG');assert.equal(r.error,undefined);assert.equal(r.normalSelected,false);assert.equal(r.alternativeSelected,true);assert.deepEqual(r.calls,['persist','continue','payment']);});
test('an unavailable or ambiguous code never falls back or advances to payment',async()=>{for(const [code,opts]of [['missing',{}],['pe-NORMAL2-0to1KG',{duplicate:true}]]){const r=await run(code,opts);assert.ok(r.error);assert.deepEqual(r.calls,[]);}});
test('a disabled native option cannot be selected or used to enter payment',async()=>{const r=await run('pe-NORMAL2-0to1KG',{disabled:true});assert.ok(r.error);assert.deepEqual(r.calls,[]);});
