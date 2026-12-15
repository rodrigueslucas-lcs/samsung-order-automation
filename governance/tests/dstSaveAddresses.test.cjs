const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const contracts=require('../../utils/dstAddressContracts.cjs');const {chromium,expect}=require('@playwright/test');
const load=file=>fs.readFileSync(file,'utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
const hasFixture=vm.runInNewContext(load('flows/smb/dstAddressJourney.js')+'\nhasFixture;',{contracts});
function fixture({market='PE',store='BASE_STORE',allowed=true,missingBilling=false,saveCount=2,cleanupFails=false,nativeFails=false}={}){
 const calls=[];const fixtures={shipping:{street:'QA AUTOMATION S',number:'123'},billing:{street:'QA AUTOMATION B',number:'124'}};
 const cart={deliveryAddress:{id:'NEW-S',line1:fixtures.shipping.street,line2:'123'},billingAddress:missingBilling?null:{id:'NEW-B',line1:fixtures.billing.street,line2:'124'}};
 const before={addresses:[{id:'OLD',line1:'Existing street',line2:'100'}]};
 const api=vm.runInNewContext(load('flows/smb/dstSaveAddresses.js')+'\nrunDstSaveAddresses;',{contracts,hasFixture,openDstDelivery:()=>{throw Error('unexpected default adapter')},continueDstPayment:()=>{throw Error('unexpected default adapter')},proveDstDestination:()=>{throw Error('unexpected default adapter')},process:{env:{ALLOW_PROFILE_WRITE:allowed?'1':'0'}}});
 const ops={openDstDelivery:async()=>calls.push('native-delivery'),dstSavedFixtures:()=>fixtures,fillDstSavedFixtures:async()=>{calls.push('both-forms-and-saves');if(nativeFails)throw Error('native save rejected')},continueDstPayment:async(p,c,e,options)=>{assert.equal(options.invoice,true);assert.equal(options.fresh,true);calls.push('native-payment-navigation')},proveDstDestination:async()=>calls.push('collapsed-shipping-proof'),ownedAddressSession:(p,r,b,signatures)=>{assert.equal(b,before);assert.equal(signatures.length,2);return{proveSaved:async()=>{calls.push('both-backend-records');return Array(saveCount).fill({id:'OWNED'})},cleanup:async()=>{calls.push('owned-only-cleanup');if(cleanupFails)throw Error('cleanup rejected')}}}};
 return{calls,run:()=>api({}, {},{market,store},{read:async key=>key==='addresses'?before:cart},async()=>{calls.push('native-add');return{}},ops)};
}
for(const [market,store]of [['PE','BASE_STORE'],['PE','EPP'],['CL','BASE_STORE'],['CL','EPP'],['CO','EPP'],['CO','BASE_STORE']])test(`${market} ${store} Save proves two native forms and both persisted records with mandatory owned cleanup`,async()=>{
 const f=fixture({market,store});await f.run();assert.deepEqual(f.calls,['native-add','native-delivery','both-forms-and-saves','native-payment-navigation','both-backend-records','collapsed-shipping-proof','owned-only-cleanup']);
});
test('missing authorization stops before Cart; missing Billing or one saved record never passes',async()=>{
 const blocked=fixture({allowed:false});await assert.rejects(blocked.run(),/AUTHORIZATION_REQUIRED/);assert.deepEqual(blocked.calls,[]);
 for(const options of [{missingBilling:true},{saveCount:1}]){const f=fixture(options);await assert.rejects(f.run());assert.equal(f.calls.at(-1),'owned-only-cleanup');}
});
test('failed Save and failed cleanup both remain visible; neither authorizes another submit',async()=>{
 const f=fixture({nativeFails:true,cleanupFails:true});await assert.rejects(f.run(),error=>error.name==='AggregateError'&&error.errors.length===2);assert.equal(f.calls.filter(c=>c==='both-forms-and-saves').length,1);assert.ok(!f.calls.includes('native-payment-navigation'));
});
test('native Save controls are independently enabled and checked in Shipping and Billing, never a third global checkbox',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await page.setContent('<input type="checkbox" id="unrelated"><section data-activestepname="CHECKOUT_STEP_DELIVERY">'+['app-customer-address-v2','app-billing-address-v2'].map(tag=>`<${tag}><mat-checkbox><input type="checkbox" name="saveInAddressBook"><div class="mdc-checkbox" onclick="this.previousElementSibling.checked=true">Guardar dirección</div></mat-checkbox></${tag}>`).join('')+'</section>');
  const enable=vm.runInNewContext(load('flows/smb/dstSaveAddresses.js')+'\nenableDstAddressSaves;',{expect});
  await enable(page);await expect(page.locator('#unrelated')).not.toBeChecked();await expect(page.locator('input[name="saveInAddressBook"]:checked')).toHaveCount(2);
 }finally{await browser.close();}
});
test('Save fixture composition retains approved geography/identity/house data and only namespaces the existing QA marker',()=>{
 const original={street:'APPROVED SHIPPING',number:'123',department:'APPROVED',region:'APPROVED',commune:'APPROVED'};
 const billing={...original,street:'APPROVED BILLING',number:'124',companyTaxNumber:'SYNTHETIC'};
 const api=vm.runInNewContext(load('flows/smb/dstSaveAddresses.js')+'\ndstSavedFixtures;',{dstShippingFixture:()=>original,peAddressFixtures:()=>({billing}),clBillingFixture:billing,ProfilePage:{prototype:{qaAddress(marker,base){return{...base,street:'QA AUTOMATION '+marker,number:'TC '+marker}}}}});
 for(const market of ['PE','CL']){
  const id=market==='PE'?'SAM-25086':'SAM-24813',entry={market,store:'EPP',id};
  const result=api({}, entry,12345);
  assert.equal(result.shipping.street,`QA AUTOMATION DST ${id.replace(/-/g,' ')} 12345 S`);assert.match(result.billing.street,/ B$/);
  assert.doesNotMatch(result.shipping.street,/-/);assert.doesNotMatch(result.billing.street,/-/);
  // Exact native line2 pattern captured in the CL failing trace; the old QA
  // marker is invalid while both independently generated addresses are valid.
  const nativeStreet=/^(?!\s*$)[0-9a-zA-ZáéíóúñüÁÉÍÓÚÑÜ\s]*$/;
  assert.equal(nativeStreet.test(`QA AUTOMATION DST ${id} 12345 S`),false);
  assert.match(result.shipping.street,nativeStreet);assert.match(result.billing.street,nativeStreet);
  assert.equal(entry.id,id);
  assert.equal(result.shipping.number,original.number);assert.equal(result.billing.number,billing.number);assert.equal(result.shipping.region,original.region);assert.equal(result.billing.companyTaxNumber,billing.companyTaxNumber);
 }
 const co=api({}, {market:'CO'},12345);assert.equal(co.shipping.number,'113-2345');assert.equal(co.billing.number,'114-2345');assert.equal(original.street,'APPROVED SHIPPING');
 assert.throws(()=>api({}, {market:'MX'},12345),/NOT_REVIEWED/);
});
