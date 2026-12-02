const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
function fixture({store='BASE_STORE',action='new',lookup=true,missing=false}={}){
 const calls=[];let checked=false;const mode={filter(){return this;},first(){return this;},nth(){return this;},locator(){return this;},async click(){checked=true;},async check(){checked=true;},async isChecked(){return checked;},async uncheck(){checked=false;},async count(){return 1;}};
 const page={getByRole:()=>mode,url:()=> 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_DELIVERY'};
 function expect(value){return{async toBeVisible(){},async toBeChecked(){assert.equal(checked,true);},toBe(v){assert.equal(value,v);},async toHaveURL(re){assert.match(page.url(),re);},not:{async toBeChecked(){assert.equal(checked,false);}}};}
 class Checkout{constructor(p,options){calls.push(options?'programme-po':'base-po');}async waitForRegisteredAddressModes(){calls.push('modes');}async validateCheckoutSummary(){calls.push('summary');}async fillDelivery(a,opts){assert.equal(opts.registered,true);calls.push('native-shipping-readbacks');return{lookupStatus:lookup?200:500,selectedColonia:'SYNTHETIC',district:'SYNTHETIC',region:'SYNTHETIC'};}}
 const source=fs.readFileSync('flows/smb/dstMxAddresses.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 const api=vm.runInNewContext(source+'\nrunMxAddressPrefix;',{expect,MxCheckoutPage:Checkout,runtime:{getEppRuntimeData:()=>missing?null:{delivery:{postalCode:'SYNTHETIC',street:'SYNTHETIC',exteriorNumber:'SYNTHETIC'}},getEppContact:()=>missing?null:{firstName:'SYNTHETIC'}},business:{proveCheckout:async()=>calls.push('programme-proof'),completeContact:async()=>{}},reachDelivery:async()=>calls.push('base-delivery')});
 return{calls,run:()=>api(page,{proceedToAuthenticatedCheckout:async()=>calls.push('checkout')},{sku:'SYNTHETIC'},{market:'MX',store,action})};
}
for(const store of ['BASE_STORE','EPP']){
 test(`${store} new/billing/save/edit prove native shipping but explicitly retain official gaps`,async()=>{for(const action of ['new','billing','save','edit']){const f=fixture({store,action});await assert.rejects(f.run(),/DST_OFFICIAL_GAP/);assert.ok(f.calls.includes('native-shipping-readbacks'));assert.ok(!f.calls.includes('summary'));}});
 test(`${store} saved prefix requires actual checked mode and summary, never claims Payment`,async()=>{const f=fixture({store,action:'saved'});await assert.rejects(f.run(),/saved-address row\/readback/);assert.ok(f.calls.includes('summary'));assert.ok(!f.calls.includes('native-shipping-readbacks'));});
}
test('failed native postcode lookup fails instead of reaching the planned gap',async()=>{const f=fixture({lookup:false});await assert.rejects(f.run(),e=>!String(e).includes('DST_OFFICIAL_GAP'));});
test('missing EPP shipping/contact cannot start checkout',async()=>{const f=fixture({store:'EPP',missing:true});await assert.rejects(f.run(),/FIXTURE_REQUIRED/);assert.deepEqual(f.calls,[]);});
