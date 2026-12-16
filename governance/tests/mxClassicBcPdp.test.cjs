const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('@playwright/test');
const {prepareMxClassicBcPdp,classicBcAddControl}=require('../../utils/mxClassicBcPdp.cjs');
const sku='SM-QATEST';
test('MX Ultra rejects other markets and requires native variant and total before Add',async()=>{
 const {prepareMxUltraBcPdp}=require('../../utils/mxClassicBcPdp.cjs');
 const model='SM-S938BZBMLTM',url='https://p6-pre-qa2.samsung.com/mx/smartphones/galaxy-s25-ultra/buy/';
 await assert.rejects(prepareMxUltraBcPdp({url:()=>url.replace('/mx/','/co/')},model),/SCOPE_INVALID/);
 await assert.rejects(prepareMxUltraBcPdp({url:()=>url},sku),/SCOPE_INVALID/);
 const browser=await chromium.launch({headless:true});
 try {
  const page=await browser.newPage();
  const attrs='data-modelcode="'+model+'" data-modelprice="35999"';
  const options=['device-rdo','memory-rdo ','basic-color'].map((name,i)=>
    '<input type="radio" id="id'+i+'" name="'+name+'" '+attrs+(i===2?'':' checked')+'><label for="id'+i+'">'+['Ultra','512GB','Azul Titanio'][i]+'</label>').join('');
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:options+
    '<div class="hubble-product__summary-product-price device-price-info">$ 35,999.00</div>'+
    '<a an-ac="addToCart" canaddtocart="true" '+attrs+'>Continuar</a>'}));
  await page.goto(url);
  const result=await prepareMxUltraBcPdp(page,model);
  assert.equal(result.evidence.price,35999);
  assert.equal(result.evidence.colorText,'Azul Titanio');
  assert.equal(await page.locator('#id2').isChecked(),true);
  await page.locator('.device-price-info').evaluate(e=>e.textContent='$ 1,499.96');
  await assert.rejects(prepareMxUltraBcPdp(page,model),/DISPLAY_PRICE_MISMATCH/);
 }finally{await browser.close()}
});
async function fixture(price,run,{hydrated=false}={}){const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<input type="radio" name="pd-color" id="color" data-modelcode="${sku}"><label for="color">Azul QA</label><input type="radio" name="pd-device-memory" id="memory" data-modelcode="${sku}" data-modelprice="2599"><label for="memory">64 GB $${price}</label><input type="radio" name="pd-trade-in" id="trade" data-modelcode="${sku}"><label for="trade" ${hydrated ? `onclick="document.querySelector('[an-ac]').removeAttribute('canaddtocart')"` : ''}>NO</label><a role="button" an-ac="addToCart" data-modelcode="${sku}" data-modelprice="2599" canaddtocart="true" onclick="document.body.dataset.add='clicked'">Agregar al carrito</a>`}));await page.goto('https://p6-pre-qa2.samsung.com/mx/smartphones/galaxy-a/qa-sm-qatest/buy/');await run(page);}finally{await browser.close();}}
test('classic BC requires selected native exact-SKU colour/storage, matching price and trade-in opt-out without submitting',async()=>{
 await fixture('2,599.00',async page=>{const {add,evidence}=await prepareMxClassicBcPdp(page,sku);assert.equal(evidence.colorText,'Azul QA');assert.equal(evidence.price,2599);assert.equal(evidence.modelCode,sku);assert.equal(await add.getAttribute('data-modelcode'),sku);assert.equal(await page.locator('body').getAttribute('data-add'),null);assert.equal(await page.locator('#trade').isChecked(),true);});
});
test('mismatched displayed price cannot reach Add or pass from a selected colour alone',async()=>{
 await fixture('2,600.00',async page=>{await assert.rejects(prepareMxClassicBcPdp(page,sku),/PRICE_OR_COLOUR_UNPROVEN/);assert.equal(await page.locator('body').getAttribute('data-add'),null);});
});
test('classic PDP rejects foreign scope or a different product route before inspecting controls',async()=>{
 for(const url of ['https://www.samsung.com/mx/smartphones/qa-sm-qatest/buy/','https://p6-pre-qa2.samsung.com/co/smartphones/qa-sm-qatest/buy/','https://p6-pre-qa2.samsung.com/mx/smartphones/qa-sm-other/buy/'])await assert.rejects(prepareMxClassicBcPdp({url:()=>url},sku),/SCOPE_INVALID/);
});

test('hydrated classic CTA remains usable when native Trade-in selection removes its legacy canaddtocart attribute',async()=>{
 await fixture('2,599.00',async page=>{
  const {add,evidence}=await prepareMxClassicBcPdp(page,sku);
  assert.equal(await add.getAttribute('canaddtocart'),null);assert.equal(await add.isVisible(),true);
  assert.equal(evidence.modelCode,sku);assert.equal(evidence.colorText,'Azul QA');assert.equal(evidence.price,2599);
  assert.equal(await page.locator('#color').isChecked(),true);assert.equal(await page.locator('#memory').isChecked(),true);
  assert.equal(await page.locator('#trade').isChecked(),true);assert.equal(await page.locator('body').getAttribute('data-add'),null);
 },{hydrated:true});
});

test('hydration compatibility never accepts an explicit false/pending flag, disabled CTA or another SKU',async()=>{
 await fixture('2,599.00',async page=>{
  const add=page.locator('a[an-ac="addToCart"]');
  for(const flag of ['false','pending']){
   await add.evaluate((n,v)=>n.setAttribute('canaddtocart',v),flag);assert.equal(await classicBcAddControl(page,sku).isVisible(),false);
  }
  await add.evaluate(n=>n.removeAttribute('canaddtocart'));assert.equal(await classicBcAddControl(page,sku).isVisible(),true);
  for(const name of ['aria-disabled','disabled']){
   await add.evaluate((n,k)=>n.setAttribute(k,'true'),name);assert.equal(await classicBcAddControl(page,sku).isVisible(),false);await add.evaluate((n,k)=>n.removeAttribute(k),name);
  }
  for(const name of ['disabled','is-disabled','cta--disabled']){
   await add.evaluate((n,c)=>n.classList.add(c),name);assert.equal(await classicBcAddControl(page,sku).isVisible(),false);await add.evaluate((n,c)=>n.classList.remove(c),name);
  }
  await add.evaluate(n=>n.setAttribute('data-modelcode','SM-OTHER'));assert.equal(await classicBcAddControl(page,sku).isVisible(),false);
  assert.equal(await page.locator('body').getAttribute('data-add'),null);
 });
});
