const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('tests/markets/cl/qst/base-store/official-p1.spec.js','utf8');
const start=source.indexOf('  async function clRegisteredDelivery('),end=source.indexOf('  const clGuestDelivery =',start);
assert.ok(start >= 0 && end > start, 'Expected a bounded registered-delivery helper');
function fixture(fail=false){
 const calls=[],cfg={sku:'SYNTHETIC',cartUrl:new URL('https://stg2.shop.samsung.com/cl/cart')};
 const locator={first(){return this},filter(){return this},async waitFor(){}};
 const page={getByText:()=>locator,async goto(){calls.push('cart');if(fail)throw Error('NATIVE_FAILURE')}};
 const context={async close(){calls.push('close')}};
 const run=vm.runInNewContext(source.slice(start,end)+'\nclRegisteredDelivery;',{config:()=>cfg,clQstAddressProof:{async watchClDeliveryReminder(target){assert.equal(target,page);calls.push('reminder')}},authenticatedPage:async()=>({page,context}),CartPage:class{async proceedToAuthenticatedCheckout(){calls.push('checkout')}},completeClRegisteredContact:async()=>calls.push('contact'),expect:()=>({async toHaveURL(){}})});
 return {calls,cfg,page,context,run};
}
test('CL saved-address reader is installed before cart/checkout navigation and receives the same config',async()=>{
 const f=fixture();const result=await f.run({}, {observePage:async(page,cfg)=>{assert.equal(page,f.page);assert.equal(cfg,f.cfg);f.calls.push('observer')}});
 assert.deepEqual(f.calls,['observer','cart','checkout','contact','reminder']);assert.equal(result.context,f.context);
});
test('CL preparation failures close only the owned context and retain the original error',async()=>{
 const f=fixture(true);await assert.rejects(f.run({}, {observePage:()=>f.calls.push('observer')}),/NATIVE_FAILURE/);assert.deepEqual(f.calls,['observer','cart','close']);
});