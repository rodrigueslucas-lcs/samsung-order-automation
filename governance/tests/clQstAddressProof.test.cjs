const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {chromium,expect}=require('@playwright/test');
const contracts=require('../../utils/dstAddressContracts.cjs');
test('CL delivery closes only the native cart reminder covering Save and leaves unrelated actions alone',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:`
    <input type="checkbox" checked name="saveInAddressBook">
    <div class="ins-custom-cart-reminder-container-c4605" style="position:fixed;inset:0">
     Aún tienes productos en tu carrito
     <button class="ins-close-button-c4605" onclick="this.parentElement.remove()">x</button>
     <button onclick="window.sent=true">Finalizar compra</button>
    </div>
    <button class="ins-close-button-c4008" onclick="window.sent=true">x</button>`}));
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_DELIVERY');
  await require('../../utils/clQstAddressProof.cjs').watchClDeliveryReminder(page);
  await page.getByRole('checkbox').uncheck({timeout:5000});
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  assert.equal(await page.evaluate(()=>window.sent),undefined);
  assert.equal(await page.locator('.ins-close-button-c4008').count(),1);
 }finally{await browser.close()}
});
const create=vm.runInNewContext(fs.readFileSync('utils/clQstAddressProof.cjs','utf8')+'\ncreateClQstDestinationProof;',{URL,module:{exports:{}},require:id=>id==='@playwright/test'?{expect:expect.configure({timeout:300})}:contracts});
test('native CL address Edit is distinct from delivery-mode and saved-profile Edit, with no first-match fallback',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();
  const endpoint='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/carts/current/deliverymodes/options';
  let requests=0;
  const link=(kind)=>`<div class="delivery-item-actions"><a class="actions__edit" href="#" onclick="event.preventDefault();sessionStorage.edit='${kind}';history.pushState({},'', '?step=CHECKOUT_STEP_DELIVERY');fetch('${endpoint}')">Editar</a></div>`;
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<section data-activestepname="CHECKOUT_STEP_DELIVERY"><div class="address-details">${link('address')}</div><div class="delivery-item-wrapper">${link('mode')}</div><div class="saved-address__actions">${link('profile')}</div><app-customer-address-v2><mat-radio-button><label><input type="radio">Anadir nueva direccion</label></mat-radio-button><mat-checkbox><label><input name="saveInAddressBook" type="checkbox" checked>Guardar direccion para una proxima compra</label></mat-checkbox></app-customer-address-v2></section>`}));
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  await page.route(endpoint, r=>r.fulfill({status:++requests===1?200:503,headers:{'Access-Control-Allow-Origin':'*'},body:'{}'}));
  await create().edit(page);assert.equal(await page.getByRole('checkbox').isChecked(),false);assert.equal(requests,1);assert.equal(await page.evaluate(()=>sessionStorage.edit),'address');
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  await assert.rejects(create().edit(page),/CL_DELIVERY_OPTIONS_RELOAD_FAILED/);
  assert.equal(requests,2);
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');await page.evaluate(()=>{sessionStorage.removeItem('edit');document.querySelector('.address-details').append(document.querySelector('.address-details .delivery-item-actions').cloneNode(true))});
  await assert.rejects(create().edit(page));assert.equal(await page.evaluate(()=>sessionStorage.getItem('edit')),null);
 }finally{await browser.close()}
});
test('CL QST proves saved identity/Home before Edit and all changed address fields after Edit, with normal hydration wait',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<section data-activestepname="CHECKOUT_STEP_DELIVERY">2. Delivery</section>'}));
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  const saved={id:'owned-saved',line1:'100',line2:'Calle QA'},changed={line1:'200',line2:'Avenida QA'};let actual=saved;
  const reads={read:async()=>({deliveryAddress:actual,deliveryMode:{code:'cl-NORMAL'}})},proof=create();
  await proof.prove(page,reads,saved);assert.throws(()=>proof.assertCompleted());
  actual=changed;await page.evaluate(()=>setTimeout(()=>document.querySelector('section').textContent='Avenida QA 200',80));
  await proof.prove(page,reads,changed);proof.assertCompleted();
  await assert.rejects(proof.prove(page,reads,changed),/AMBIGUOUS/);
 }finally{await browser.close()}
});
test('wrong persisted ID, pickup, missing final summary and other-market routes cannot pass',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<section data-activestepname="CHECKOUT_STEP_DELIVERY">2. Delivery</section>'}));
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  const saved={id:'owned-saved',line1:'100',line2:'Calle QA'},changed={line1:'200',line2:'Avenida QA'};
  for(const cart of [{deliveryAddress:{...saved,id:'other'},deliveryMode:{code:'cl-NORMAL'}},{deliveryAddress:saved,deliveryMode:{code:'cl-PICKUP'}}])await assert.rejects(create().prove(page,{read:async()=>cart},saved));
  const proof=create();await proof.prove(page,{read:async()=>({deliveryAddress:saved,deliveryMode:{code:'cl-NORMAL'}})},saved);
  await assert.rejects(proof.prove(page,{read:async()=>({deliveryAddress:changed,deliveryMode:{code:'cl-NORMAL'}})},changed));assert.throws(()=>proof.assertCompleted());
  await page.goto('https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  await assert.rejects(create().prove(page,{read:async()=>{throw Error('MUST_NOT_READ')}},saved),/CL_QST_NATIVE_PAYMENT_CHECKPOINT_REQUIRED/);
 }finally{await browser.close()}
});

test('CL saved checkout requires a rendered payment panel and matching saved ID even with identical address lines',async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage();
  const saved={id:'saved',line1:'123',line2:'QA'};
  const cart={deliveryAddress:saved,deliveryMode:{code:'cl-NORMAL'}};
  const reads={read:async()=>cart};
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<section data-activestepname="CHECKOUT_STEP_DELIVERY">Delivery</section><section data-activestepname="CHECKOUT_STEP_PAYMENT"><app-payment-modes>Payment</app-payment-modes></section>'}));
  await page.goto('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT');
  const {proveClSavedCheckout:prove}=require('../../utils/clQstAddressProof.cjs');
  await page.locator('app-payment-modes').evaluate(el=>{
   el.hidden=true;
   setTimeout(()=>{el.hidden=false},5500);
  });
  await prove(page,reads,saved);
  assert.equal(await page.locator('app-payment-modes').isVisible(),true);
  await assert.rejects(prove(page,reads,{...saved,id:'other'}),/NOT_PERSISTED/);
  await assert.rejects(prove(page,reads,{...saved,id:null}),/ID_REQUIRED/);
  await page.locator('app-payment-modes').evaluate(el=>el.remove());
  await assert.rejects(prove(page,reads,saved),/toBeVisible/);
 } finally {await browser.close()}
});
