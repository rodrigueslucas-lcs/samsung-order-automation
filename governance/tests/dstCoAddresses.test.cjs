const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
function fixture({store='EPP',action='new',overwrite=false,saves=2,missingContact=false,wrongSummary=false,marketingRequired=false,marketingAllowed=false}={}){
 let step='DELIVERY';const calls=[];const fields=new Map();let selected;
 const node=key=>{if(fields.has(key))return fields.get(key);const n={key,value:'',checked:/saveInAddressBook|sameAsShipping/.test(key),first(){return this;},nth(i){return node(key+'-'+i);},getByText(){return this;},locator(){return this;},async click(){this.checked=true;selected=this;calls.push(key+'-click');},async fill(v){this.value=overwrite?'WRONG':v;calls.push(key+'-fill');},async count(){return this.key.includes('marketingOptIn')?Number(marketingRequired):1;},async getAttribute(){return marketingRequired?'':null;},async check(){this.checked=true;calls.push(key+'-check');},async isChecked(){return this.checked;},async uncheck(){this.checked=false;calls.push('unchecked');},async isEnabled(){return true;}};fields.set(key,n);return n;};
 const delivery={locator:node,getByRole:()=>({})};
 const payment=()=>{step='PAYMENT';node('.address-details__delivery-address').value='113-43';node('.address-details__billing-address').value=wrongSummary?'113-43':node('input[name="line1"]').value;calls.push('payment-navigation');};const page={url:()=> 'https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_'+step,locator:key=>key.startsWith('[data-activestepname=')?delivery:node(key),getByRole(role,opts){if(role==='button')return{click:async()=>payment()};assert.equal(role,'option');return{async click(){selected.value=opts.name;calls.push('native-option');}};}};
 function expect(v){return{async toBeVisible(){},async toBeChecked(){assert.equal(v.checked,true);},async toHaveCount(n){assert.equal(v.key?.includes('saveInAddressBook')?saves:1,n);},async toHaveURL(re){assert.match(page.url(),re);},async toContainText(text){assert.ok(v.value.includes(text));},async toHaveValue(value){if(value instanceof RegExp||Object.prototype.toString.call(value)==='[object RegExp]')assert.match(v.value,value);else assert.equal(v.value,value);},not:{async toBeChecked(){assert.equal(v.checked,false);}}};}
 const source=fs.readFileSync('flows/smb/dstCoAddresses.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 const api=vm.runInNewContext(source+'\n({runCoAddressCase});',{Date:{now:()=>42},process:{env:{CO_EPP_ALLOW_PRIMARY_MARKETING:marketingAllowed?'1':'0'}},transition:{advanceCoDeliveryToPayment:async()=>payment()},eppCheckout:{selectCoEppStandardDelivery:async()=>calls.push('standard-delivery')},expect,reachDelivery:async()=>calls.push('base-delivery'),business:{proveCheckout:async()=>calls.push('programme-proof'),assertStoreRoute:()=>calls.push('programme-payment-proof'),completeContact:async()=>{throw Error('not in Contact');}},runtime:{getEppContact:()=>missingContact?null:{firstName:'SYNTHETIC'}},readiness:{waitForCoShippingForm:async()=>calls.push('native-form')},reminder:{dismissCoNotificationReminder:async()=>{}}});
 return{calls,fields,run:()=>api.runCoAddressCase(page,{proceedToAuthenticatedCheckout:async()=>calls.push('checkout')},{market:'CO'},{market:'CO',store,action})};
}
test('CO EPP new proves native Shipping and Billing, all fields read back and both Save controls unchecked',async()=>{const f=fixture();await f.run();assert.equal(f.calls.filter(x=>x==='native-option').length,6);assert.ok(f.calls.includes('programme-proof'));assert.equal(f.fields.get('input[name="line1"]').value,'Carrera 7 #113-43, Oficina 607, Usaquen');assert.equal(f.fields.get('input[name="line2_c"]').value,'113-43');assert.equal(f.fields.get('input[name="saveInAddressBook"]:not([disabled])-0').checked,false);assert.equal(f.fields.get('input[name="saveInAddressBook"]:not([disabled])-1').checked,false);});
test('field readback mismatch or missing Save controls fails, never partial-as-PASS',async()=>{for(const opts of [{overwrite:true},{saves:1}]){const f=fixture(opts);await assert.rejects(f.run());}});
test('CO save/edit partials stop after proven fields and explicitly report remaining official clauses',async()=>{for(const store of ['BASE_STORE','EPP'])for(const action of ['save','edit']){const f=fixture({store,action});await assert.rejects(f.run(),/DST_OFFICIAL_GAP/);assert.ok(f.calls.includes('input[name="line1"]-fill'));}});
test('missing programme contact cannot start checkout',async()=>{const f=fixture({missingContact:true});await assert.rejects(f.run(),/CONTACT_REQUIRED/);assert.deepEqual(f.calls,[]);});

test('native hidden Material radios are selected through their visible scoped label',async()=>{
 const {chromium,expect}=require('@playwright/test');const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  await page.setContent('<section id="delivery">'+['Shipping','Billing'].map(kind=>`<mat-radio-button><input id="${kind}" type="radio" name="addressOption${kind}" value="NEW_ADDRESS" style="display:none"><label for="${kind}">Nueva dirección</label></mat-radio-button>`).join('')+'</section><mat-radio-button><input type="radio" name="outside"><label>Nueva dirección</label></mat-radio-button>');
  const source=fs.readFileSync('flows/smb/dstCoAddresses.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
  const select=vm.runInNewContext(source+'\nselectCoAddressMode;',{expect:input=>{const check=expect.configure({timeout:300})(input);return{toHaveCount:n=>check.toHaveCount(n),toBeVisible:()=>check.toBeVisible({timeout:300}),toBeChecked:()=>check.toBeChecked()};},reminder:{dismissCoNotificationReminder:async()=>{}}});
  for(const kind of ['Shipping','Billing']){
   const input=page.locator(`#${kind}`);await expect(input).not.toBeVisible();
   await select(page,page.locator('#delivery'),kind);await expect(input).toBeChecked();
  }
  await expect(page.locator('input[name="outside"]')).not.toBeChecked();
  await assert.rejects(select(page,page.locator('#delivery'),'Unrelated'),/count|elements|visible/i);
 }finally{await browser.close();}
});

test('native address mode waits for delayed schema rendering before its shorter uniqueness assertion',async()=>{
 const {chromium,expect}=require('@playwright/test');const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await page.setContent('<section id="delivery"></section>');
  await page.evaluate(()=>setTimeout(()=>{document.querySelector('#delivery').innerHTML='<mat-radio-button><input id="late" type="radio" name="addressOptionShipping" value="NEW_ADDRESS" style="display:none"><label for="late">Nueva dirección</label></mat-radio-button>';},750));
  const source=fs.readFileSync('flows/smb/dstCoAddresses.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
  const select=vm.runInNewContext(source+'\nselectCoAddressMode;',{expect:expect.configure({timeout:50}),reminder:{dismissCoNotificationReminder:async()=>{}}});
  await select(page,page.locator('#delivery'),'Shipping');await expect(page.locator('#late')).toBeChecked();
 }finally{await browser.close();}
});


test('CO Contact reuses existing email readiness before generic proof; Delivery does not wait on collapsed Contact',async()=>{
 const source=fs.readFileSync('flows/smb/dstCoAddresses.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 for(const step of ['CONTACT_INFO','DELIVERY']){
  const calls=[];let ready=step==='DELIVERY';
  const business={waitForEppContactEmail:async(page,config,...options)=>{assert.equal(config.market,'CO');assert.deepEqual(options,[]);calls.push('email-ready');await new Promise(resolve=>setTimeout(resolve,20));ready=true;},proveCheckout:async()=>{assert.equal(ready,true);calls.push('proof')}};
  const prove=vm.runInNewContext(source+'\nproveCoDstCheckout;',{business});
  await prove({url:()=>`https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_${step}`},{market:'CO'});
  assert.deepEqual(calls,step==='CONTACT_INFO'?['email-ready','proof']:['proof']);
 }
 const prove=vm.runInNewContext(source+'\nproveCoDstCheckout;',{business:{waitForEppContactEmail:async()=>{throw Error('NATIVE_CONTACT_NOT_READY')},proveCheckout:async()=>assert.fail('readiness failure cannot be bypassed')}});
 await assert.rejects(prove({url:()=>'?step=CHECKOUT_STEP_CONTACT_INFO'},{market:'CO'}),/NATIVE_CONTACT_NOT_READY/);
});


test('CO distinct Billing reuses the existing QST synthetic number in both stores and proves both Payment summaries',async()=>{for(const store of ['BASE_STORE','EPP']){const f=fixture({store,action:'billing'});await f.run();assert.equal(f.fields.get('input[name="line1"]').value,'Carrera 7 #114-42, Oficina 607, Usaquen');assert.equal(f.fields.get('input[name="line2_c"]').value,'113-43');assert.equal(f.calls.filter(x=>x==='payment-navigation').length,1);assert.ok(!f.calls.some(x=>/submit|order/.test(x)));assert.equal(f.fields.get('input[name="sameAsShipping"]').checked,false);}});
test('CO Billing cannot pass if the Payment summary loses its independently entered address',async()=>{for(const store of ['BASE_STORE','EPP'])await assert.rejects(fixture({store,action:'billing',wrongSummary:true}).run());});
test('CO EPP required marketing cannot be implicitly accepted and blocks before Payment',async()=>{const f=fixture({action:'billing',marketingRequired:true});await assert.rejects(f.run(),/CONSENT_REQUIRED/);assert.ok(!f.calls.includes('payment-navigation'));assert.ok(!f.calls.some(x=>x.includes('marketingOptIn')&&x.endsWith('-check')));});
test('CO EPP explicit QA marketing permission preserves distinct Billing and reaches only Payment',async()=>{const f=fixture({action:'billing',marketingRequired:true,marketingAllowed:true});await f.run();assert.ok(f.calls.includes('payment-navigation'));assert.ok(f.calls.some(x=>x.includes('marketingOptIn')&&x.endsWith('-check')));});
