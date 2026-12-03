const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function fixture({store='BASE_STORE',action='billing',missing=false,same=false,companyReadback=true,shippingReadback=true}={}) {
  const calls=[];
  const shipping={department:'D',province:'P',district:'T',street:'SYNTHETIC SHIPPING',number:'1'};
  const billing={...shipping,street:same?shipping.street:'SYNTHETIC BILLING',companyName:'SYNTHETIC CO',companyTaxNumber:'SYNTHETIC TAX'};
  let save=true;let url='https://stg2.shop.samsung.com/pe/checkout/one?step=CHECKOUT_STEP_DELIVERY';
  const checkbox={async isChecked(){return save;},async uncheck(){save=false;calls.push('no-profile-save');}};
  const billingMode={checked:false,async isVisible(){return true;},async check(){this.checked=true;calls.push('new-billing-mode');}};
  const node={locator(selector){assert.equal(selector,'span');return node;},getByText(name){assert.equal(name,'Nueva dirección');return{click:()=>billingMode.check()};},getByRole(role,opts){if(role==='checkbox'&&opts.name==='Deseo factura')return{checked:true,async check(){calls.push('invoice');}};if(role==='checkbox')return checkbox;if(role==='radio')return billingMode;if(role==='textbox')return{value:companyReadback?({'companyName':billing.companyName,'companyTaxNumber':billing.companyTaxNumber,line1:billing.street,line2:billing.number}[opts.name]):'WRONG'};return{async textContent(){return {'Departamento':billing.department,'Provincia':billing.province,'Distrito':billing.district}[opts.name];}};}};
  const page={url:()=>url,getByRole:()=>node,locator:()=>node};
  function expect(value){return{async toBeVisible(){calls.push('visible');},async toBeChecked(){assert.equal(value===checkbox?save:value.checked,true);},not:{async toBeChecked(){assert.equal(save,false);}},async toHaveValue(v){assert.equal(value.value,v);},toBe(v){assert.equal(value,v);},async toHaveURL(pattern){assert.match(url,pattern);}};}
  class CheckoutPage {
    constructor(p,opts){calls.push(opts?'programme-po':'base-po');}
    async selectNewAuthenticatedAddress(){calls.push('new');}
    async fillAddress(value){assert.equal(value,shipping);calls.push('fill-shipping');}
    async validateAddressValues(value){assert.ok(shippingReadback,'shipping overwritten');calls.push('shipping-readback');}
    async validateDifferentBillingAddress(value){assert.equal(value,billing);assert.equal(billingMode.checked,true,'Billing form must use native new-address mode');calls.push('fill-billing');}
    async selectSavedAddressAndValidate(){calls.push('existing-saved');}
    async selectShippingMethod(){calls.push('shipping-mode');}
    async acceptTerms(){calls.push('base-terms');}
    async continueToPayment(){calls.push('payment-navigation-only');url=url.replace('DELIVERY','PAYMENT');}
  }
  const source=fs.readFileSync('flows/smb/dstPeAddresses.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
  const api=vm.runInNewContext(source+'\n({runPeAddressCase,peAddressFixtures});',{expect,CheckoutPage,testData:{address:missing?null:shipping,billingAddress:missing?null:billing},runtime:{getEppRuntimeData:()=>missing?null:{delivery:shipping}},business:{proveCheckout:async()=>calls.push('programme-checkout-proof'),assertStoreRoute:()=>calls.push('programme-payment-proof')},reachDelivery:async()=>calls.push('base-delivery'),eppContact:async()=>{throw Error('not in Contact');},acceptPeEppTerms:async()=>calls.push('programme-terms'),invalidPeAddress:async(p,c,a)=>{assert.equal(a,shipping);assert.equal(save,false);calls.push('existing-field-specific-invalidity-and-error');}});
  const cart={async proceedToAuthenticatedCheckout(){calls.push('programme-checkout');}};
  return{run:()=>api.runPeAddressCase(page,cart,{market:'PE'},{market:'PE',store,action}),calls};
}
for(const store of ['BASE_STORE','EPP']){
 test(`${store} new proves shipping, distinct billing identity/readbacks and stays at Delivery`,async()=>{const f=fixture({store,action:'new'});await f.run();assert.equal(f.calls.filter(c=>c==='shipping-readback').length,2);assert.ok(f.calls.includes('fill-billing'));assert.ok(!f.calls.includes('payment-navigation-only'));assert.ok(f.calls.includes('no-profile-save'));});
 test(`${store} billing reaches Payment only after all readbacks and native shipping/terms`,async()=>{const f=fixture({store});await f.run();assert.ok(f.calls.indexOf('shipping-mode')>f.calls.indexOf('fill-billing'));assert.ok(f.calls.indexOf('payment-navigation-only')>f.calls.indexOf(store==='EPP'?'programme-terms':'base-terms'));});
 test(`${store} saved uses existing address and needs no new address fixture`,async()=>{const f=fixture({store,action:'saved',missing:true});await f.run();assert.ok(f.calls.includes('existing-saved'));assert.ok(!f.calls.includes('fill-billing'));assert.ok(f.calls.includes('payment-navigation-only'));});
}
test('missing/identical fixtures cannot start checkout',async()=>{for(const opts of [{missing:true},{same:true}]){const f=fixture(opts);await assert.rejects(f.run(),/FIXTURE_REQUIRED/);assert.deepEqual(f.calls,[]);}});
test('new address does not invent a distinct-address prerequisite from the separate billing TC',async()=>{const f=fixture({action:'new',same:true});await f.run();assert.ok(f.calls.includes('fill-billing'));assert.ok(!f.calls.includes('payment-navigation-only'));});
test('PE EPP invalid reuses field-specific native error contract with profile Save off, without Billing/Payment',async()=>{const f=fixture({store:'EPP',action:'invalid'});await f.run();assert.ok(f.calls.includes('existing-field-specific-invalidity-and-error'));assert.ok(!f.calls.includes('fill-billing'));assert.ok(!f.calls.includes('payment-navigation-only'));});
test('billing identity mismatch or shipping overwritten fails before Payment',async()=>{for(const opts of [{companyReadback:false},{shippingReadback:false}]){const f=fixture(opts);await assert.rejects(f.run());assert.ok(!f.calls.includes('payment-navigation-only'));}});
test('Save/Edit partials explicitly fail at remaining official gap; no fake PASS/profile write',async()=>{for(const action of ['save','edit']){const f=fixture({action});await assert.rejects(f.run(),/DST_OFFICIAL_GAP/);assert.ok(f.calls.includes('fill-billing'));assert.ok(!f.calls.includes('payment-navigation-only'));assert.ok(f.calls.includes('no-profile-save'));}});

test('native saved billing defaults switch only the billing radio before location fields are required',async()=>{
 const {chromium,expect:pwExpect}=require('@playwright/test');
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  const source=fs.readFileSync('flows/smb/dstPeAddresses.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
  const select=vm.runInNewContext(source+'\nselectPeNewBillingAddress;', {expect:pwExpect.configure({timeout:300})});
  await page.setContent('<section><input type="radio" name="shipping" aria-label="Nueva dirección"></section><app-billing-address-v2><input type="checkbox" aria-label="Deseo factura"><input type="radio" name="billing" aria-label="Dirección guardada" checked><div style="position:relative;height:30px"><input id="fresh-billing" type="radio" name="billing" aria-label="Nueva dirección" style="position:absolute;left:0;width:20px;height:20px" onchange="document.querySelector(\'select\').hidden=false"><div class="mat-mdc-radio-touch-target" style="position:absolute;left:0;top:0;width:26px;height:26px"></div><label for="fresh-billing" style="margin-left:35px"><span>Nueva dirección</span></label></div><b>Nueva dirección</b><select aria-label="Departamento" hidden><option>Fixture</option></select></app-billing-address-v2>');
  await select(page);
  await pwExpect(page.locator('app-billing-address-v2').getByRole('radio',{name:'Nueva dirección',exact:true})).toBeChecked();
  await pwExpect(page.locator('section').getByRole('radio')).not.toBeChecked();
  await page.locator('select').evaluate(node=>node.remove());
  await assert.rejects(select(page),/visible/);
 }finally{await browser.close();}
});
