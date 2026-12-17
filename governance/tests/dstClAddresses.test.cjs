const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
function fixture({store='BASE_STORE',action='saved',matches=1,selectedIndices=[],readback=true,missing=false,billingOverwrite=false}={}){
 const calls=[];let url='https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_DELIVERY';
 const fields=new Map();
 const node=key=>{if(fields.has(key))return fields.get(key);const n={key,checked:key==='save',total:matches,async count(){return this.total;},nth(index){return {...this,total:1,checked:selectedIndices.includes(index)};},value:'',first(){return this;},async isChecked(){return this.checked;},async uncheck(){this.checked=false;calls.push('unsaved');},async fill(v){this.value=readback?v:'WRONG';calls.push('fill');},locator(){return{click:async()=>{this.checked=true;calls.push(key+'-selected');}};}};fields.set(key,n);return n;};
 const shipping={getByRole(role,opts){return node(String(opts.name).includes('Mis direcciones')?'saved-mode':'approved-address');},locator(s){return node(s.includes('saveInAddressBook')?'save':s);}};
 const page={url:()=>url,locator:()=>shipping,getByRole:()=>node('new-mode')};
 function expect(value){return{async toBeVisible(){},async toBeChecked(){assert.equal(value.checked,true);},async toHaveCount(n){assert.equal(value.total,n);},async toContainText(v){assert.ok(String(value.value).includes(v));},async toHaveValue(v){assert.equal(value.value,v);},async toHaveURL(re){assert.match(url,re);},not:{async toBeChecked(){assert.equal(value.checked,false);}}};}
 const source=fs.readFileSync('flows/smb/dstClAddresses.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 const api=vm.runInNewContext(source+'\n({runClAddressCase,clShippingFixture,enterClShipping});',{expect,runtime:{getEppRuntimeData:()=>missing?null:{delivery:{region:'Metropolitana',commune:'SYNTHETIC COMMUNE',street:'SYNTHETIC STREET',number:'1'}}},business:{proveCheckout:async()=>calls.push('programme-proof'),assertStoreRoute:()=>calls.push('programme-payment-proof')},reachDelivery:async()=>calls.push('base-delivery'),eppContact:async()=>{},selectClCheckoutOption:async(p,control,name)=>{control.value=typeof name==='string'?name:'Metropolitana';calls.push('native-option');},enterClBilling:async()=>{calls.push('billing-fields');if(billingOverwrite)node('input[name="line2"]:visible').value='WRONG';return{street:'QA AUTOMATION BILLING',number:'124'};},continueClRegisteredDeliveryToPayment:async(p,options={})=>{if(options.addressReady)assert.equal(options.receipt,'FACTURA');else assert.ok(node('approved-address').checked || selectedIndices.length===1);calls.push('payment-navigation-only');url=url.replace('DELIVERY','PAYMENT');},selectClEppReceipt:async()=>calls.push('receipt')});
 return{calls,shipping:options=>api.enterClShipping(page,shipping,{region:"Metropolitana",commune:"Synthetic",street:"QA",number:"123"},options),run:()=>api.runClAddressCase(page,{proceedToAuthenticatedCheckout:async()=>calls.push('programme-checkout')},{market:'CL',checkoutCommune:missing?'':'SYNTHETIC COMMUNE'},{market:'CL',store,action})};
}
for(const store of ['BASE_STORE','EPP']){
 test(`${store} selects exact existing approved destination before Payment, no new profile address`,async()=>{const f=fixture({store});await f.run();assert.ok(f.calls.includes('approved-address-selected'));assert.ok(f.calls.includes('payment-navigation-only'));assert.ok(!f.calls.includes('fill'));if(store==='EPP')assert.ok(f.calls.indexOf('receipt')<f.calls.indexOf('payment-navigation-only'));});
 test(`${store} Shipping/Billing prefix cannot pass Save/Edit official cases`,async()=>{for(const action of ['save','edit']){const f=fixture({store,action});await assert.rejects(f.run(),/DST_OFFICIAL_GAP/);assert.ok(f.calls.includes('fill'));assert.ok(f.calls.includes('unsaved'));assert.ok(!f.calls.includes('payment-navigation-only'));}});
}
test('missing or ambiguous approved saved destination fails before Payment',async()=>{for(const matches of [0,2]){const f=fixture({matches});await assert.rejects(f.run());assert.ok(!f.calls.includes('payment-navigation-only'));}});
test('missing fixture cannot open checkout and mismatched shipping readback cannot reach completion',async()=>{const a=fixture({missing:true});await assert.rejects(a.run(),/FIXTURE_REQUIRED/);assert.deepEqual(a.calls,[]);const b=fixture({action:'new',readback:false});await assert.rejects(b.run(),e=>!String(e).includes('DST_OFFICIAL_GAP'));assert.ok(!b.calls.includes('payment-navigation-only'));});

test('multiple approved destinations retain exactly one checked native address without selecting another',async()=>{const f=fixture({matches:3,selectedIndices:[1]});await f.run();assert.ok(f.calls.includes('payment-navigation-only'));assert.ok(!f.calls.includes('approved-address-selected'));});
test('multiple checked native destinations are rejected before advancing',async()=>{const f=fixture({matches:3,selectedIndices:[0,1]});await assert.rejects(f.run(),/SELECTION_AMBIGUOUS/);assert.ok(!f.calls.includes('payment-navigation-only'));});

for(const store of ['BASE_STORE','EPP'])for(const action of ['new','billing'])test(`${store} ${action} proves both native addresses; only different-address contract navigates to Payment`,async()=>{const f=fixture({store,action});await f.run();assert.ok(f.calls.includes('billing-fields'));assert.equal(f.calls.includes('payment-navigation-only'),action==='billing');});
test('Billing cannot overwrite the native Shipping fields',async()=>{for(const store of ['BASE_STORE','EPP']){const f=fixture({store,action:'billing',billingOverwrite:true});await assert.rejects(f.run());assert.ok(!f.calls.includes('payment-navigation-only'));}});

test('CL explicit save scenario preserves native shipping selection while non-save callers still clear it', async () => {
  const f = fixture();
  await f.shipping({ preserveSave:true });
  assert.ok(!f.calls.includes('unsaved'));
  await f.shipping();
  assert.equal(f.calls.filter(item => item === 'unsaved').length, 1);
});
