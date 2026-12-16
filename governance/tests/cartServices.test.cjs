const {test}=require('node:test');
const assert=require('node:assert/strict');
const service=require('../../flows/smb/cartServices.cjs');
const config={market:'CO',environment:'S2',sku:'SM-A346MLVELTC',scPlusPlanSku:'P-GT-NCXCS0HV',cartUrl:new URL('https://stg2.shop.samsung.com/co/cart')};
const money=value=>({value,currencyIso:'COP'});
function carts(){
 const before={entries:[{product:{code:config.sku},quantity:1}],totalPrice:money(1000000)};
 const after={entries:[{product:{code:config.sku},quantity:1,selectedAddedServices:[{serviceProduct:{code:config.scPlusPlanSku},quantity:1}]},{product:{code:config.scPlusPlanSku},quantity:1,isServiceEntry:true,totalPrice:money(200000)}],totalPrice:money(1200000)};
 return {before,after};
}
test('CO Care+ accepts only fully reconciled redistribution of the same order discount',()=>{
 const {before,after}=carts();
 for(const cart of [before,after]){
  cart.appliedOrderPromotions=[{promotion:{code:'cart-discount'}}];
  cart.totalDiscounts={value:219992};
 }
 before.totalPrice=money(1979928);
 after.totalPrice=money(2179928);
 Object.assign(before.entries[0],{totalBasePrice:money(2199920),discountValue:219992,totalPrice:money(1979928)});
 Object.assign(after.entries[0],{totalBasePrice:money(2199920),discountValue:201659,totalPrice:money(1998261)});
 Object.assign(after.entries[1],{totalBasePrice:money(200000),discountValue:18333,totalPrice:money(181667)});
 const proof=service.serviceEvidence(before,after,config,200000);
 assert.equal(proof.allocatedDiscount,18333);
 assert.equal(proof.servicePrice,181667);
 for(const mutate of [a=>a.entries[0].discountValue++,a=>a.entries[1].totalBasePrice.value++,
  a=>a.entries[0].totalPrice.value--,a=>a.totalDiscounts.value--,a=>a.totalPrice.value--,
  a=>a.totalDiscounts.currencyIso='CLP',a=>a.appliedOrderPromotions=[],a=>a.entries[1].totalBasePrice.currencyIso='CLP',
  a=>a.appliedOrderPromotions[0].promotion.code='different']){
  const changed=structuredClone(after);mutate(changed);
  assert.throws(()=>service.serviceEvidence(before,changed,config,200000),/PRICE_COMPOSITION/);
 }
});
test('Care quote uses observed COP amount rather than a fixed fixture price',()=>{
 assert.equal(service.servicePrice('$ 200.000'),200000);
 assert.equal(service.servicePrice('$ 175.000'),175000);
 for(const text of ['$0','$ 200.00','$200.000 $1.000','no price'])assert.throws(()=>service.servicePrice(text));
});
test('Care proof requires exact linked plan, quantity, currency and total delta',()=>{
 const {before,after}=carts();assert.equal(service.serviceEvidence(before,after,config,200000).servicePrice,200000);
 for(const edit of [a=>a.entries[0].selectedAddedServices=[],a=>a.entries[1].product.code='OTHER',a=>a.entries[1].quantity=2,a=>a.entries[1].totalPrice.currencyIso='CLP',a=>a.totalPrice.value=1000000]){
  const broken=structuredClone(after);edit(broken);assert.throws(()=>service.serviceEvidence(before,broken,config,200000));
 }
 const dirty=structuredClone(before);dirty.entries[0].quantity=2;assert.throws(()=>service.serviceEvidence(dirty,after,config,200000));
});
test('Care rejects Production, another market path and missing approved plan before any action',()=>{
 for(const change of [{cartUrl:new URL('https://shop.samsung.com/co/cart')},{cartUrl:new URL('https://stg2.shop.samsung.com/cl/cart')},{scPlusPlanSku:''},{environment:'S3'}])assert.throws(()=>service.serviceScope({...config,...change}));
});
test('Care preserves companion products rather than clearing unrelated cart rows',()=>{
 const {before,after}=carts(),companion={product:{code:'RF32CG5910B1CO'},quantity:1,totalPrice:money(4000000)};
 before.entries.push(companion);after.entries.push(structuredClone(companion));
 assert.equal(service.serviceEvidence(before,after,config,200000).servicePrice,200000);
 after.entries[2].quantity=2;assert.throws(()=>service.serviceEvidence(before,after,config,200000),/UNRELATED_PRODUCT_CHANGED/);
});
test('source readiness awaits native cart data and never adds an already existing approved SKU',async()=>{
 let resolve,adds=0;const pending=new Promise(r=>{resolve=r});
 const task=service.prepareCoCareSource({},config,async()=>adds++,{read:()=>pending});
 await Promise.resolve();assert.equal(adds,0);
 resolve(carts().before);await task;assert.equal(adds,0);
 let reads=0;await service.prepareCoCareSource({},config,async()=>adds++,{read:async()=>++reads===1?{entries:[]}:carts().before});assert.equal(adds,1);assert.equal(reads,2);
 await assert.rejects(service.prepareCoCareSource({},config,async()=>adds++,{read:async()=>{throw Error('read failed')}}),/read failed/);assert.equal(adds,1);
 await assert.rejects(service.prepareCoCareSource({},config,async()=>adds++,{read:async()=>({})}),/ENTRIES_UNPROVEN/);assert.equal(adds,1);
});
test('native CO service removal confirms only the service dialog and preserves unrelated Remove controls',async()=>{
 const {chromium}=require('@playwright/test');const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();
  await page.setContent('<main><button aria-label="Remove" onclick="window.wrong=true">Product</button><button onclick="document.querySelector(\'section\').hidden=false">Remove Servicios Especiales</button></main><section role="dialog" hidden><p>¿Seguro que quieres eliminar este produto del carrito?</p><button onclick="window.removed=(window.removed||0)+1;this.parentElement.hidden=true">Sí, eliminar</button></section>');
  await service.confirmCoCareRemoval(page);assert.equal(await page.evaluate(()=>window.removed),1);assert.equal(await page.evaluate(()=>window.wrong),undefined);
 }finally{await browser.close();}
});
