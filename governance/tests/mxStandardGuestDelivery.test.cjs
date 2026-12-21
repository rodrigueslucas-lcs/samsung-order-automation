const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {chromium,expect}=require('@playwright/test');
let browser;before(async()=>{browser=await chromium.launch({headless:true})});after(async()=>browser?.close());
const source=fs.readFileSync('flows/mx/guestStandardPayment.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'');
const select=vm.runInNewContext(source+'\nselectMxStandardDeliveryAndContinue;',{expect:expect.configure({timeout:400}),URL});
for(const deliveryText of ['Entrega Estándar','Entrega Día Siguiente']){
 test('MX Cash can use the available mode '+deliveryText,async()=>{
  await fixture({groups:2,checked:true,deliveryText},async(p,c,s)=>{
   await select(p,c,{delivery:'STANDARD_OR_NEXT_DAY'});
   assert.equal(s.posts,0);
   assert.equal(s.invoices,1);
  });
 });
}
async function fixture({groups=1,checked=false,duplicate=false,status=200,origin='https://stg2.shop.samsung.com',deliveryText='Entrega Estándar',conditions=0}={},run){
 const context=await browser.newContext();try{const page=await context.newPage(),state={posts:0,invoices:0};
 const options=Array.from({length:groups},(_,i)=>`<label class="delivery-mode-tab-label" for="s${i}"><input id="s${i}" name="group${duplicate?0:i}delivery_mode_option" type="radio" ${checked?'checked':''} onchange="fetch('https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/mx/users/current/carts/current/deliverymodes/update',{method:'POST'})">${deliveryText}</label>`).join('');
 await page.route('**/*',route=>{if(new URL(route.request().url()).hostname==='s2-smb-api-cdn.ecom-stg.samsung.com'){state.posts++;return route.fulfill({status,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:'{}'})}return route.fulfill({contentType:'text/html; charset=utf-8',body:options+`<button onclick="location.href='/mx/checkout/one?step=CHECKOUT_STEP_PAYMENT'">Continuar</button>`})});
 await page.goto(origin+'/mx/checkout/one?step=CHECKOUT_STEP_DELIVERY');
 if(conditions)await page.evaluate(count=>{for(let i=0;i<count;i++)document.body.insertAdjacentHTML('afterbegin',`<label><input type="checkbox">Reconozco y acepto que el producto puede incluir detalles estéticos</label>`);document.body.insertAdjacentHTML('afterbegin','<label><input id="marketing" type="checkbox">Deseo recibir ofertas</label>')},conditions);
 await run(page,{selectNoInvoice:async()=>{state.invoices++;if(conditions)state.marketing=await page.locator('#marketing').isChecked()}},state);
 }finally{await context.close()}
}
test('already-selected Standard does not wait for a nonexistent update',async()=>fixture({checked:true},async(p,c,s)=>{await select(p,c);assert.equal(s.posts,0);assert.equal(s.invoices,1);assert.match(p.url(),/CHECKOUT_STEP_PAYMENT/)}));
test('SAM-25015 waits for both S25+ defaults while preserving the mobile layout observer and operator SKU',async()=>{
  const mobile=fs.readFileSync('flows/smb/dstMobileUi.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export /g,'');
  const observe=()=>{};
  const env={};
  const run=vm.runInNewContext(mobile+'\nreachMobileMxPayment;',{
    URL,process:{env},reachClGuestPayment(){},
    reachMxGuestPayment(page,product,email,options){
      assert.equal(options.observeLayout,observe);
      return {product,delivery:options.selectMobileDelivery(page,{})};
    },
    selectMxStandardDeliveryAndContinue:(_page,_checkout,options)=>options,
  });
  const config={environment:'S2',sku:'SM-F741BAKJLTM',baseUrl:'https://stg2.shop.samsung.com/mx/'};
  const chosen=run({},config,observe);
  assert.equal(chosen.product.sku,'SM-S936BDBMLTM');
  assert.equal(chosen.delivery.waitForGroupDefaults,true);
  assert.equal(chosen.delivery.acceptProductConditions,true);
  env.MX_QST_SKU=config.sku;
  const override=run({},config,observe);
  assert.equal(override.product,config);
  assert.equal(override.delivery.waitForGroupDefaults,false);
  assert.equal(override.delivery.acceptProductConditions,false);
});
test('MX home delivery waits for both pending defaults before choosing Standard only once',async()=>fixture({groups:2},async(p,c,s)=>{
  await p.evaluate(()=>{
    const labels=document.querySelectorAll('label');
    labels[0].insertAdjacentHTML('afterend','<label class="delivery-mode-tab-label"><input type="radio" name="group0delivery_mode_option" id="scheduled">Entrega Programada</label>');
    setTimeout(()=>{
      document.querySelector('#scheduled').checked=true;
      document.querySelector('#s1').checked=true;
    },350);
  });
  await select(p,c,{waitForGroupDefaults:true,verifyDelivery:async({choices})=>{
    for(const {radio} of choices) assert.ok(await radio.isChecked());
  }});
  assert.equal(s.posts,1);
  assert.equal(s.invoices,1);
}));
test('Cash may explicitly use observed Next Day for all groups; Standard never silently falls back',async()=>{
 await fixture({groups:2,checked:true,deliveryText:'Entrega Día Siguiente'},async(p,c,s)=>{await select(p,c,{delivery:'NEXT_DAY'});assert.equal(s.posts,0);assert.equal(s.invoices,1)});
 await fixture({checked:true,deliveryText:'Entrega Día Siguiente'},async(p,c,s)=>{await assert.rejects(select(p,c));assert.equal(s.invoices,0)});
 await fixture({},async(p,c,s)=>{await assert.rejects(select(p,c,{delivery:'INVENTED'}),/NOT_APPROVED/);assert.equal(s.posts,0)});
});
test('two native delivery groups each require their own acknowledged Standard selection',async()=>fixture({groups:2},async(p,c,s)=>{await select(p,c);assert.equal(s.posts,2);assert.equal(s.invoices,1);assert.match(p.url(),/CHECKOUT_STEP_PAYMENT/)}));
test('product-condition acceptance requires explicit opt-in and one checkbox per native delivery group',async()=>{
 await fixture({groups:2,checked:true,conditions:2},async(p,c,s)=>{await select(p,c,{acceptProductConditions:true});assert.equal(s.invoices,1);assert.equal(s.marketing,false)});
 await fixture({checked:true,conditions:1},async(p,c,s)=>{await assert.rejects(select(p,c),/ACCEPTANCE_REQUIRED/);assert.equal(s.invoices,0)});
 await fixture({checked:true,conditions:2},async(p,c,s)=>{await assert.rejects(select(p,c,{acceptProductConditions:true}),/GROUP_AMBIGUOUS/);assert.equal(s.invoices,0)});
});
test('ambiguous duplicate group is rejected before any selection or Continue',async()=>fixture({groups:2,duplicate:true},async(p,c,s)=>{await assert.rejects(select(p,c),/GROUP_AMBIGUOUS/);assert.equal(s.posts,0);assert.equal(s.invoices,0);assert.match(p.url(),/CHECKOUT_STEP_DELIVERY/)}));
test('a rejected delivery update cannot authorize Continue',async()=>fixture({status:500},async(p,c,s)=>{await assert.rejects(select(p,c));assert.equal(s.posts,1);assert.equal(s.invoices,0);assert.match(p.url(),/CHECKOUT_STEP_DELIVERY/)}));
test('missing Standard and unsupported S1 cannot manufacture a selection',async()=>{await fixture({groups:0},async(p,c)=>assert.rejects(select(p,c)));await fixture({origin:'https://stg.shop.samsung.com'},async(p,c,s)=>{await assert.rejects(select(p,c),/S2_DELIVERY_REQUIRED/);assert.equal(s.posts,0)})});
test('MX tracking retains Next Day selected by the late deliverymodes response for both groups', async () => {
  await fixture({groups:2}, async (p,c,s) => {
    await p.evaluate(() => {
      for (const i of [0,1]) {
        const label = document.createElement('label');
        label.className='delivery-mode-tab-label';
        label.innerHTML='<input type="radio" name="group'+i+'delivery_mode_option">Entrega Día Siguiente';
        document.body.append(label);
        setTimeout(() => { label.querySelector('input').checked=true; }, 300+i*200);
      }
    });
    await select(p,c,{delivery:'STANDARD_OR_NEXT_DAY',waitForGroupDefaults:true,
      verifyDelivery:async({delivery,choices})=>{
        assert.equal(delivery,'NEXT_DAY');
        assert.equal(choices.length,2);
        for (const {radio} of choices) assert.ok(await radio.isChecked());
      }});
    assert.equal(s.posts,0);
    assert.equal(s.invoices,1);
  });
});
