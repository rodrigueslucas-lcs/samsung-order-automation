const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function expect(value){return{async toBeVisible(){assert.notEqual(value.visible,false);},async toHaveCount(n){assert.equal(await value.count(),n);},async toHaveValue(want){const actual=await value.inputValue();if(want instanceof RegExp||want?.test)assert.ok(want.test(actual));else assert.equal(actual,want);},not:{async toHaveValue(want){assert.notEqual(await value.inputValue(),want);}},async toHaveURL(want){assert.ok(want.test(value.url()));}};}
expect.poll=fn=>({async toBe(want){assert.equal(await fn(),want);}});
function api(context={}){
 const source=fs.readFileSync('flows/smb/dstSummaryScenarios.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 return vm.runInNewContext(source+'\n({cartDetails,eppContact,runSummaryCase});',{expect,...context});
}
function panelFixture(missing){const node=label=>({visible:label!==missing,async isVisible(){return this.visible;},first(){return this;},filter(){return this;},or(other){return{...this,visible:this.visible||other.visible};},locator(){return node('panel');},getByRole(){return node('coupon');},getByPlaceholder(){return node('coupon');},getByText(pattern){return node(/Rewards/.test(pattern.source)?'rewards':/savings/.test(pattern.source)?'savings':'info');}});const panel=node('panel');return{getByRole:()=>({...node('heading'),locator:()=>panel}),getByText:()=>node('available-coupons')};}
test('explicit Savings row cannot be silently omitted; a rendered zero must still match readback',async()=>{
 const rows=[];const helpers=api({priceRow:async(p,label,value)=>rows.push(value.value)});
 for(const value of [-1,NaN])await assert.rejects(helpers.cartDetails({}, {read:async()=>({totalDiscounts:{value}})},'MX'),/READBACK_INVALID/);
 await assert.rejects(helpers.cartDetails(panelFixture('savings'),{read:async()=>({totalDiscounts:{value:0}})},'MX'),/SAVINGS_DATA_REQUIRED/);
 await helpers.cartDetails(panelFixture(),{read:async()=>({totalDiscounts:{value:0}})},'MX');assert.deepEqual(rows,[0]);
});
for(const market of ['MX','CO','PE'])test(`${market} cart contract requires coupon, native savings and its market-specific text`,async()=>{
 const rows=[];const helpers=api({priceRow:async(panel,label,money)=>rows.push(money.value)});
 await helpers.cartDetails(panelFixture(),{read:async()=>({totalDiscounts:{value:50}})},market);assert.deepEqual(rows,[50]);
 for(const missing of ['coupon','info',market==='PE'?'available-coupons':'rewards'])await assert.rejects(helpers.cartDetails(panelFixture(missing),{read:async()=>({totalDiscounts:{value:50}})},market));
});
test('promotion requires real applied public messages before checkout navigation',async()=>{
 let checkout=0;const helpers=api();await assert.rejects(helpers.runSummaryCase({}, {proceedToAuthenticatedCheckout:async()=>checkout++},{},{kind:'promotion'},{read:async()=>({promotions:[]})}),/PROMOTION_DATA_REQUIRED/);assert.equal(checkout,0);
});
for(const kind of ['checkout-cta','checkout-summary','promotion'])test(`${kind} uses native cart transition and same-programme checkout proof`,async()=>{
 const calls=[];const helpers=api({business:{proveCheckout:async()=>calls.push('same-programme')},summary:async(p,c,r,options)=>{assert.equal(options.rightSide,true);calls.push('summary');}});
 await helpers.runSummaryCase({}, {proceedToAuthenticatedCheckout:async()=>calls.push('checkout')},{},{kind,store:'EPP'},{read:async()=>({promotions:['Public fixture message']})});
 assert.deepEqual(calls,kind==='checkout-cta'?['checkout','same-programme']:['checkout','same-programme','summary']);
});
test('mobile contract proves both stages without clicking the payment CTA',async()=>{
 const calls=[];const helpers=api({stickyAtScrollPositions:async(p,c,label)=>calls.push(label),reachDelivery:async()=>calls.push('delivery')});
 const control={filter(){return this;},first(){return this;},click(){assert.fail('Payment must never be clicked');}};
 await helpers.runSummaryCase({getByRole:()=>control},{continueButton:control},{},{kind:'sticky',market:'CO'},{});
 assert.deepEqual(calls,['Cart checkout','delivery','Checkout payment navigation']);
});
test('MX mobile requires strict sticky checks on Cart and the native Delivery Continue, without clicking Payment',async()=>{
 const calls=[];
 const control={filter(){return this;},first(){return this;},click(){assert.fail('No Payment navigation in sticky case');}};
 const page={locator(selector){assert.equal(selector,'[data-activestepname="CHECKOUT_STEP_DELIVERY"]');calls.push('native-MX-delivery');return{getByRole(role,{name}){assert.equal(role,'button');assert.ok(name.test('Continuar'));assert.ok(!name.test('Continuar al pago'));return control;}};}};
 const helpers=api({stickyAtScrollPositions:async(p,c,label)=>{assert.equal(c,control);calls.push(label);},reachDelivery:async()=>calls.push('delivery')});
 await helpers.runSummaryCase(page,{continueButton:control},{},{kind:'sticky',market:'MX'},{});
 assert.deepEqual(calls,['Cart checkout','delivery','native-MX-delivery','Checkout payment navigation']);
});
function contactFixture({market='PE',data,emptyName=false}={}){
 let url='https://stg2.shop.samsung.com/'+market.toLowerCase()+'/multistore/synthetic/synthetic/checkout/one?step=CHECKOUT_STEP_CONTACT_INFO';
 const values={firstName:emptyName?'':'Identity First',lastName:'Identity Last',email:'identity@fixture.example',phone:'',vatNumber:''};const calls=[];
 const page={url:()=>url,locator(selector){const name=selector.match(/input\[name="([^"]+)"/)[1];return{filter(){return this;},first(){return this;},inputValue:async()=>values[name],fill:async value=>{values[name]=value;calls.push(name);}};}};
 const customer=data===undefined?{firstName:'QA First',lastName:'QA Last',phone:'synthetic-phone',documentType:'Synthetic document',documentNumber:market==='CL'?'12345678-5':'synthetic-document'}:data;
 class CheckoutPage{constructor(p,options){assert.equal(options.storefront.market,market);}async fillCustomerData(person){assert.equal(person.firstName,'Identity First');assert.equal(person.lastName,'Identity Last');assert.equal(values.email,'identity@fixture.example');calls.push('existing-contact-PO');url=url.replace('CONTACT_INFO','DELIVERY');}}
 const helpers=api({runtime:{getEppContact:()=>customer},CheckoutPage,completeClRegisteredContact:async()=>{calls.push('existing-CL-transition');url=url.replace('CONTACT_INFO','DELIVERY');},business:{assertStoreRoute:()=>calls.push('route-proof')}});
 return{helpers,page,calls,values,config:{market}};
}
test('PE contact proves prefill, preserves identity names/email and reuses document/contact PO',async()=>{const s=contactFixture();await s.helpers.eppContact(s.page,s.config);assert.deepEqual(s.calls,['phone','existing-contact-PO','route-proof']);assert.equal(s.values.email,'identity@fixture.example');});
test('CL contact fills/readbacks every required field and reuses its native transition',async()=>{const s=contactFixture({market:'CL'});await s.helpers.eppContact(s.page,s.config);assert.deepEqual(s.calls,['firstName','lastName','phone','vatNumber','existing-CL-transition','route-proof']);});
test('missing approved data or missing registered prefill never passes',async()=>{
 for(const options of [{data:null},{data:{documentNumber:'fixture'}},{emptyName:true},{market:'CL',data:{documentNumber:'invalid'}}]){const s=contactFixture(options);await assert.rejects(s.helpers.eppContact(s.page,s.config));assert.ok(!s.calls.includes('existing-contact-PO'));assert.ok(!s.calls.includes('existing-CL-transition'));}
});
test('programme pricing readback cannot consume Base Store or another programme response',async()=>{
 const source=fs.readFileSync('flows/smb/dstQuickWinAssertions.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 const {observeCart}=vm.runInNewContext(source+'\n({observeCart});',{URL,expect});let listener;
 const page={on:(event,fn)=>listener=fn,off(){}};
 const watcher=observeCart(page,'PE','S2',{site:'synthetic',rootUrl:'https://stg2.shop.samsung.com/pe/multistore/synthetic/synthetic/'});
 const response=(site,value)=>({url:()=>`https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/${site}/users/current/carts/current`,request:()=>({method:()=> 'GET'}),ok:()=>true,json:async()=>({entries:[],subTotal:{value},totalPrice:{value},totalTax:{value:0},totalDiscounts:{value:0}})});
 listener(response('pe',100));listener(response('other',200));await assert.rejects(watcher.read());listener(response('synthetic',300));const model=await watcher.read();assert.equal(model.totalPrice.value,300);assert.ok(!('entries' in model));watcher.stop();
 assert.throws(()=>observeCart(page,'PE','S2',{site:'other',rootUrl:'https://stg2.shop.samsung.com/pe/multistore/synthetic/synthetic/'}),/SCOPE_MISMATCH/);
 const base=observeCart(page,'PE','S2');listener(response('pe',400));assert.equal((await base.read()).totalPrice.value,400);base.stop();
});
