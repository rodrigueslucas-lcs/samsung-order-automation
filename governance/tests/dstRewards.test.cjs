const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
function fixture({market='MX',store='BASE_STORE',missingStage=null,transitionFails=false,missingShipping=false,schemaStatus=200,suite='DST'}={}) {
 const calls=[];let url=`https://stg2.shop.samsung.com/${market.toLowerCase()}/cart`;
 const checkbox={checked:false,count:async()=>missingShipping?0:1,isChecked:async()=>checkbox.checked,check:async()=>{checkbox.checked=true;calls.push('native-checked');},click:async()=>{checkbox.checked=true;calls.push('native-label-click');},filter(){return this;},first(){return this;},getByRole(){return this;},getByText(){return this;},locator(){return this;}};
 const page={waitForResponse:async predicate=>{const r={url:()=> 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/dynamicforms/CHECKOUT_BILLING_ADDRESS',request:()=>({method:()=> 'GET'}),ok:()=>schemaStatus===200,finished:async()=>{calls.push('native-schema-ready');return null}};assert.equal(predicate(r),true);return r;},getByRole:()=>checkbox,locator:()=>checkbox,url:()=>url};
 const toPayment=async()=>{if(transitionFails)throw Error('native transition failed');calls.push('payment-navigation-only');url=url.replace('DELIVERY','PAYMENT');};
 function expect(value){return{async toHaveCount(n){assert.equal(await value.count(),n);},async toBeVisible(){calls.push('native-control-visible');},async toBeChecked(){assert.equal(value.checked,true);},async toHaveURL(re){assert.match(url,re);},toBe(v){assert.equal(value,v);}};}
 const source=fs.readFileSync('flows/smb/dstRewards.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 const api=vm.runInNewContext(source+'\nrunRegisteredRewards;',{URL,expect,assertions:{validateRewardsText:async(p,stage)=>{if(stage===missingStage)throw Error('missing native tooltip '+stage);calls.push(stage+'-text-and-tooltip');return{stage};}},reachDelivery:async()=>{calls.push('native-delivery');url=`https://stg2.shop.samsung.com/${market.toLowerCase()}/checkout/one?step=CHECKOUT_STEP_DELIVERY`;},MxCheckoutPage:class{async fillDelivery(a,opts){assert.equal(opts.registered,true);calls.push('approved-mx-shipping');}},continueMxDeliveryToPaymentWithRecovery:toPayment,clShippingFixture:()=>({commune:'SYNTHETIC'}),selectClSavedDestination:async(p,c,options)=>{assert.equal(options.retainSelected,true);assert.ok(calls.includes('native-schema-ready'));calls.push('approved-cl-saved')},continueClRegisteredDeliveryToPayment:toPayment,enterCoShippingBilling:async()=>calls.push('co-shipping-billing-readback'),coTransition:{advanceCoDeliveryToPayment:toPayment},reminder:{dismissCoNotificationReminder:async()=>{}},evidence:{recordBusinessEvidence:(info,value)=>{assert.equal(value.suite,suite);calls.push('evidence-'+value.stage)}}});
 return{calls,run:()=>api(page,{}, {environment:'S2'},{id:'SYNTHETIC',market,store}, {},{suite})};
}
for(const market of ['MX','CO','CL'])test(`${market} registered Rewards proves text+hovered tooltip and evidence on all three causal stages`,async()=>{const f=fixture({market});await f.run();assert.deepEqual(f.calls.filter(x=>x.endsWith('text-and-tooltip')),['cart-text-and-tooltip','checkout-text-and-tooltip','payment-text-and-tooltip']);assert.deepEqual(f.calls.filter(x=>x.startsWith('evidence-')),['evidence-cart','evidence-checkout','evidence-payment']);assert.ok(f.calls.indexOf('payment-navigation-only')>f.calls.indexOf('checkout-text-and-tooltip'));});
test('missing tooltip on any stage or failed native transition prevents PASS without financial submit',async()=>{for(const opts of [{missingStage:'cart'},{missingStage:'checkout'},{missingStage:'payment'},{transitionFails:true}]){const f=fixture(opts);await assert.rejects(f.run());if(opts.missingStage==='cart'||opts.missingStage==='checkout')assert.ok(!f.calls.includes('payment-navigation-only'));}});
test('EPP or other market cannot be reassigned to registered Base Rewards contract',async()=>{for(const options of [{market:'PE'},{store:'EPP'}]){const f=fixture(options);await assert.rejects(f.run(),/SCOPE_NOT_REVIEWED/);assert.deepEqual(f.calls,[]);}});

test('missing MX native shipping mode fails before address entry or Payment',async()=>{
 const f=fixture({missingShipping:true});await assert.rejects(f.run());
 assert.ok(!f.calls.includes('approved-mx-shipping'));assert.ok(!f.calls.includes('payment-navigation-only'));
});

test('MX Rewards waits for native hidden radio and selects its visible label before postal entry',async()=>{
 const {chromium,expect}=require('@playwright/test');const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  await page.setContent('<section data-activestepname="CHECKOUT_STEP_DELIVERY"><mat-radio-button><input id="fresh" name="addressOptionShipping" value="NEW_ADDRESS" type="radio" style="display:none" onchange="document.querySelector(\'input[name=postalCode]\').hidden=false"><label for="fresh">Nueva dirección</label></mat-radio-button><input name="postalCode" aria-label="postalCode" hidden></section><input type="radio" name="outside">');
  const source=fs.readFileSync('flows/smb/dstRewards.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
  const select=vm.runInNewContext(source+'\nselectMxRewardsShipping;',{expect:expect.configure({timeout:300})});
  await expect(page.locator('#fresh')).not.toBeVisible();
  await page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]').evaluate(node=>{
   const markup=node.innerHTML;node.innerHTML='';setTimeout(()=>{node.innerHTML=markup;},700);
  });
  await expect(page.locator('#fresh')).toHaveCount(0);
  await select(page);
  await expect(page.locator('#fresh')).toBeChecked();
  await expect(page.getByRole('textbox',{name:'postalCode',exact:true})).toBeVisible();
  await expect(page.locator('input[name="outside"]')).not.toBeChecked();
 }finally{await browser.close();}
});


test('CL Rewards cannot select an address or navigate Payment after its native schema failed',async()=>{const f=fixture({market:'CL',schemaStatus:503});await assert.rejects(f.run(),/SCHEMA_NOT_READY/);assert.ok(!f.calls.includes('approved-cl-saved'));assert.ok(!f.calls.includes('payment-navigation-only'));});

test('QST reuse preserves QST reporting while the default remains DST',async()=>{const f=fixture({market:'CL',suite:'QST'});await f.run();assert.equal(f.calls.filter(x=>x.startsWith('evidence-')).length,3);});
test('unknown suite cannot relabel registered Rewards evidence',async()=>{const f=fixture({suite:'UNKNOWN'});await assert.rejects(f.run(),/SCOPE_NOT_REVIEWED/);assert.deepEqual(f.calls,[]);});
