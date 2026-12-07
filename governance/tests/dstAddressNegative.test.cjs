const{test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const text=fs.readFileSync('flows/smb/dstAddressNegative.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
test('native invalid value and its own meaningful field error are mandatory; unrelated/absent/server messages cannot pass',async()=>{
 const{chromium,expect}=require('@playwright/test');const browser=await chromium.launch({headless:true});
 try{
  const prove=vm.runInNewContext(text+'\nproveInvalidAddressField;',{expect:expect.configure({timeout:300})});
  for(const mode of ['ok','native-cl','valid-field','missing-error','unrelated-error','server-message']){
   const page=await browser.newPage();
   try{
    const required=mode==='valid-field'?'':'required';const message=mode==='server-message'?'Service unavailable':mode==='native-cl'?' Calle es necesario ':'Dirección requerida';const visible=['missing-error','unrelated-error'].includes(mode)?'none':'block';
    await page.route('https://fixture.example.test/**',route=>route.fulfill({contentType:'text/html',body:`<mat-form-field><input aria-label="street" ${required} value="Valid street"><mat-error style="display:${visible}">${message}</mat-error></mat-form-field><mat-form-field><input><mat-error>Dirección requerida</mat-error></mat-form-field>`}));
    await page.goto('https://fixture.example.test/checkout/one?step=CHECKOUT_STEP_DELIVERY');const field=page.getByRole('textbox',{name:'street',exact:true});
    if(['ok','native-cl'].includes(mode)){await prove(page,field,'');await assert.rejects(prove(page,field,'',async()=>{throw Error('DST_ADDRESS_LOOKUP_HTTP_500')}),/LOOKUP_HTTP_500/)}else await assert.rejects(prove(page,field,''));
   }finally{await page.close();}
  }
 }finally{await browser.close();}
});
function journey({market='MX',store='EPP',id='SAM-25042',lookupStatus=200,missingContact=false}={}){
 const calls=[];let url='https://stg2.shop.samsung.com/'+market.toLowerCase()+'/checkout/one?step=CHECKOUT_STEP_CONTACT_INFO';let checked=false;
 const fresh={filter(){return this},count:1,locator:()=>({click:async()=>{checked=true;calls.push('new-mode')}})};
 const field={name:'postal',filter(){return this}};const delivery={getByRole:role=>role==='radio'?fresh:field,locator:name=>({name,first(){return this}})};
 const page={url:()=>url,locator:()=>delivery,waitForResponse:async predicate=>{const request=(host,method='GET')=>({url:()=>`https://${host}/tokocommercewebservices/v2/pymesmx/getAddressForWardPostCode?postCode=00000`,request:()=>({method:()=>method}),status:()=>lookupStatus});assert.equal(predicate(request('foreign.example')),false);assert.equal(predicate(request('s2-smb-api-cdn.ecom-stg.samsung.com','POST')),false);const r=request('s2-smb-api-cdn.ecom-stg.samsung.com');assert.equal(predicate(r),true);calls.push('native-postcode');return r;}};
 const next=async()=>{calls.push('contact');url=url.replace('CONTACT_INFO','DELIVERY')};
 const expect=value=>({async toHaveURL(re){assert.match(url,re)},async toHaveCount(n){assert.equal(value.count,n)},async toBeChecked(){assert.equal(checked,true)}});
 const run=vm.runInNewContext(text+'\nproveInvalidAddressField=async(p,f,v,settle=async()=>{})=>{await settle();calls.push("field-validated");};runInvalidAddressCase;',{URL,expect,calls,runtime:{getEppContact:()=>missingContact?null:{synthetic:true}},business:{proveCheckout:async()=>calls.push('programme-proof'),completeContact:next},eppContact:next,reachDelivery:next,clShippingFixture:()=>({}),enterClShipping:async()=>calls.push('approved-shipping'),proveCoDstCheckout:async()=>calls.push('programme-proof'),selectCoAddressMode:async(p,d,kind)=>{assert.equal(kind,'Shipping');calls.push('new-mode')},MxCheckoutPage:class{async waitForRegisteredAddressModes(){calls.push('native-address-modes')}}});
 return{calls,run:()=>run(page,{proceedToAuthenticatedCheckout:async()=>calls.push('checkout')},{environment:'S2'},{market,store,id})};
}
for(const [market,store,id]of [['MX','EPP','SAM-25042'],['CO','EPP','SAM-24950'],['CL','BASE_STORE','SAM-24820'],['CL','EPP','SAM-24860']])test(`${market} ${store} reaches actual Delivery with proper Contact path before testing one invalid field`,async()=>{const f=journey({market,store,id});await f.run();assert.equal(f.calls.at(-1),'field-validated');assert.ok(f.calls.includes('contact'));if(store==='EPP')assert.ok(f.calls.includes('programme-proof'));});
test('wrong scope, absent Contact fixture and failed postal service never become a negative validation PASS',async()=>{for(const options of [{id:'SAM-25045'},{missingContact:true},{lookupStatus:500}]){const f=journey(options);await assert.rejects(f.run());assert.ok(!f.calls.includes('field-validated'));}});
