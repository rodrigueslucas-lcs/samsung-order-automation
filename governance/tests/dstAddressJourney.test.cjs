const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const contracts=require('../../utils/dstAddressContracts.cjs');
const {chromium,expect}=require('@playwright/test');
const source=fs.readFileSync('flows/smb/dstAddressJourney.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
const helpers=vm.runInNewContext(source+'\n({runDstAddressJourney,selectDstSavedAddress,editDstDelivery,fixtureParts,hasFixture,completeSavedAddressCheckout});',{contracts,expect,URL});
function model({market='PE',store='BASE_STORE',action='switch',badInitial=false,staleEdit=false,badNext=false,sameFixture=false}={}){
  const calls=[],saved={id:'SAVED',line1:'QA OLD STREET',line2:'123'},next={id:'NEW',line1:'QA NEW STREET',line2:'124'};
  let state='cart',current=saved;
  const cart=()=>({deliveryAddress:state==='edit'&&staleEdit?{...saved,id:'OTHER'}:current,deliveryMode:{code:'standard'}});
  const reads={read:async key=>{assert.equal(key,'cart');calls.push('read-'+state);return cart();}};
  const adapters={
    openDstDelivery:async()=>{assert.equal(state,'cart');state='delivery';calls.push('delivery');},
    selectDstSavedAddress:async()=>{assert.equal(state,'delivery');calls.push('select-native-saved');return saved;},
    continueDstPayment:async(p,c,e,opts)=>{calls.push(opts?.fresh?'new-payment':'saved-payment');state=opts?.fresh?'new-payment':'saved-payment';if(badInitial&&state==='saved-payment')current={...saved,id:'OTHER'};},
    proveDstDestination:async(p,r,e)=>{contracts.verifyCartDestination(cart(),e);calls.push('proof-'+state);},
    dstShippingFixture:()=>({street:sameFixture?'QA OLD STREET':'QA NEW STREET',number:sameFixture?'123':'124'}),
    editDstDelivery:async()=>{state='edit';calls.push('native-edit');},
    enterDstUnsavedShipping:async()=>{assert.equal(state,'edit');calls.push('native-new-fields');current=badNext?saved:next;},
  };
  return {calls,run:()=>helpers.runDstAddressJourney({}, {}, {market,store,action},reads,async()=>{calls.push('native-add');return{}},adapters)};
}
for(const market of ['MX','PE','CO','CL'])for(const store of ['BASE_STORE','EPP'])test(`${market} ${store} switch proves initial Payment then native Edit, changed fields and causal second Payment`,async()=>{
  const f=model({market,store});await f.run();assert.deepEqual(f.calls,['native-add','delivery','select-native-saved','saved-payment','proof-saved-payment','native-edit','read-edit','native-new-fields','new-payment','read-new-payment','proof-new-payment']);
});
test('saved selection does not borrow a new-address flow or submit any financial action',async()=>{
  const f=model({action:'saved'});await f.run();assert.deepEqual(f.calls,['native-add','delivery','select-native-saved','saved-payment','proof-saved-payment']);
});
test('wrong saved identity, stale Edit, unchanged new address or identical fixture cannot pass',async()=>{
  for(const opts of [{badInitial:true},{staleEdit:true},{badNext:true},{sameFixture:true}]){
    const f=model(opts);await assert.rejects(f.run());
    if(opts.badInitial||opts.sameFixture)assert.ok(!f.calls.includes('native-edit'));
    if(opts.staleEdit)assert.ok(!f.calls.includes('native-new-fields'));
  }
});
test('native selected-address proof scopes Shipping independently from Billing and rejects ambiguous backend rows',async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage();
    await page.setContent(`<section data-activestepname="CHECKOUT_STEP_DELIVERY"><mat-radio-button><input type="radio" name="addressOptionShipping" value="SAVED_ADDRESS" checked><label>Dirección guardada</label></mat-radio-button><app-customer-address-v2><app-address-list-v2><mat-radio-button><input type="radio" name="nativeShipping" checked><label>QA OLD STREET, 123</label></mat-radio-button></app-address-list-v2></app-customer-address-v2><app-billing-address-v2><app-address-list-v2><mat-radio-button><input type="radio" name="nativeBilling" checked><label>QA OLD STREET, 123</label></mat-radio-button></app-address-list-v2></app-billing-address-v2></section>`);
    const record={id:'OWNED',line1:'QA OLD STREET',line2:'123'};
    assert.equal((await helpers.selectDstSavedAddress(page,{read:async()=>({addresses:[record]})})).id,'OWNED');
    await assert.rejects(helpers.selectDstSavedAddress(page,{read:async()=>({addresses:[record,{...record,id:'AMBIGUOUS'}]})}),/AMBIGUOUS/);
    await assert.rejects(helpers.selectDstSavedAddress(page,{read:async()=>({addresses:[{...record,line2:'999'}]})}),/AMBIGUOUS/);
    await page.locator('input[name="nativeShipping"]').evaluate(input=>input.setAttribute('value','OWNED'));
    assert.equal((await helpers.selectDstSavedAddress(page,{read:async()=>({addresses:[record,{...record,id:'SAME-STREET-OTHER-ID'}]})})).id,'OWNED');
    await page.locator('input[name="nativeShipping"]').evaluate(input=>input.setAttribute('value','NOT-IN-THIS-ACCOUNT'));
    await assert.rejects(helpers.selectDstSavedAddress(page,{read:async()=>({addresses:[record]})}),/ID_UNPROVEN/);
  }finally{await browser.close();}
});
test('Payment Edit uses the native Delivery action, never Billing or Cart Edit',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await page.route('https://stg2.shop.samsung.com/**',r=>r.fulfill({contentType:'text/html',body:`<a class="actions__edit" onclick="window.wrong=true">Editar</a><section data-activestepname="CHECKOUT_STEP_DELIVERY"><div class="billing-item-actions"><a class="actions__edit" onclick="window.wrong=true">Editar</a></div><div class="delivery-item-actions"><a class="actions__edit" onclick="history.pushState({},'', '?step=CHECKOUT_STEP_DELIVERY')">Editar</a></div></section>`}));
  await page.goto('https://stg2.shop.samsung.com/pe/checkout/one?step=CHECKOUT_STEP_PAYMENT');await helpers.editDstDelivery(page,{}, {market:'PE',store:'BASE_STORE'});assert.equal(await page.evaluate(()=>window.wrong),undefined);
 }finally{await browser.close();}
});

for(const market of ['MX','PE','CL'])test(market+' saved QST completion binds native identity to checkout and persisted destination without financial actions',async()=>{
 const saved={id:'OWNED',line1:'QA STREET',postalCode:'12345'},calls=[];
 const adapters={selectDstSavedAddress:async()=>{calls.push('saved');return saved},continueDstPayment:async(p,c,e,o)=>{assert.equal(o.expectedDestination,saved);calls.push('checkout')},proveDstDestination:async(p,r,e)=>{assert.equal(e,saved);calls.push('persisted')}};
 const proof=await helpers.completeSavedAddressCheckout({}, {}, {market,store:'BASE_STORE'}, {},adapters);
 assert.deepEqual(calls,['saved','checkout','persisted']);assert.equal(proof.paymentSubmitted,false);assert.equal(proof.profileWritePerformed,false);
 await assert.rejects(helpers.completeSavedAddressCheckout({}, {}, {market,store:'BASE_STORE'}, {},{...adapters,proveDstDestination:async()=>{throw Error('WRONG_DESTINATION')}}),/WRONG_DESTINATION/);
});
test('MX saved checkout forwards actual saved postal code and rejects missing code rather than borrow default fixture',async()=>{
 let actual,invoiceSelected=false;
 const page={url:()=> 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_PAYMENT'};
 const noUiExpect=()=>({toHaveURL:async()=>{}});const wired=vm.runInNewContext(source+'\n({continueDstPayment});',{expect:noUiExpect,contracts,URL,MxCheckoutPage:class{async selectNoInvoice(){invoiceSelected=true}},continueMxDeliveryToPaymentWithRecovery:async(p,c,opts)=>{assert.equal(invoiceSelected,true);actual=opts}});await wired.continueDstPayment(page,{}, {market:'MX',store:'BASE_STORE'},{expectedDestination:{postalCode:'54321'}});assert.equal(actual.postalCode,'54321');
 actual=undefined;await assert.rejects(wired.continueDstPayment(page,{}, {market:'MX',store:'BASE_STORE'},{expectedDestination:{id:'NO_CODE'}}),/POSTAL_CODE_UNPROVEN/);assert.equal(actual,undefined);
});
