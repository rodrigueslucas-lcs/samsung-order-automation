const test=require('node:test'),assert=require('node:assert/strict');
const {createCausalOrderReadback}=require('../../utils/causalOrderReadback.cjs');
const code='PE261214-12345678';
function fixture(change={},old=false){
 const calls=[],order={code,site:'pe',created:Date.now(),entries:[{product:{code:'SKU'},quantity:1}],totalPrice:{value:100},...change};
 const reader=createCausalOrderReadback({market:'PE',site:'pe'},{sku:'SKU',quantity:1,expectedTotal:100,read:async path=>{calls.push(path);return path.includes('pageSize')?{orders:old?[{code,site:'pe'}]:[]}:order;}});
 return{reader,calls};
}
test('a receipt-validated deferred order can be proved by own detail GET before history listing',async()=>{const f=fixture();const baseline=await f.reader.beforeSubmit();assert.deepEqual(await f.reader.afterSubmit(baseline,{confirmedOrderCode:code}),{orderCode:code});assert.ok(f.calls.at(-1).endsWith('/'+code+'?fields=FULL'));});
test('default callers still require a new listed order and cannot use a preliminary reference',async()=>{const f=fixture();const baseline=await f.reader.beforeSubmit();assert.equal(await f.reader.afterSubmit(baseline),null);assert.equal(f.calls.length,2);});
test('a receipt for an order already present before submission is rejected',async()=>{const f=fixture({},true);const baseline=await f.reader.beforeSubmit();assert.equal(await f.reader.afterSubmit(baseline,{confirmedOrderCode:code}),null);});
for(const [name,change] of Object.entries({old:{created:Date.now()-86400000},foreignSite:{site:'another'},wrongSku:{entries:[{product:{code:'OTHER'},quantity:1}]},wrongQuantity:{entries:[{product:{code:'SKU'},quantity:2}]},wrongTotal:{totalPrice:{value:99}},wrongCode:{code:'PE261214-99999999'},cancelled:{status:'CANCELLED'}}))test('deferred receipt does not waive '+name,async()=>{const f=fixture(change),baseline=await f.reader.beforeSubmit();assert.equal(await f.reader.afterSubmit(baseline,{confirmedOrderCode:code}),null);});
