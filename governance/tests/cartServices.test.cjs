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
