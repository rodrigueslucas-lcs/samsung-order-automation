const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
function fixture({total=100,newOrder=true,badReceipt=false,blocked=false}={}){
 const calls=[],code='PE261214-12345678';let listener;
 const payment={selectPagoEfectivo:async()=>calls.push('select'),submitSelectedPaymentMode:async()=>{calls.push('submit');return{orderCode:code,type:'REDIRECT'};}};
 const page={on(_,fn){listener=fn;},off(){calls.push('detach');},context:()=>({pages:()=>[],request:{get:async()=>({ok:()=>true,json:async()=>({entries:[{product:{code:'SKU'},quantity:1}],totalPrice:{value:total}})})}})};
 const expect=value=>({toContain:expected=>assert.ok(value.includes(expected))});expect.poll=fn=>({toBe:async v=>assert.equal(fn(),v)});
 const context={URL,test:{step:async(_,fn)=>fn()},expect,orderAttempt:{assertAvailable(){calls.push('guard');if(blocked)throw Error('UNRESOLVED');},begin(){calls.push('journal');return{candidate(){calls.push('candidate');},observe(){calls.push('observe');},confirm(){calls.push('confirm');}};}},
 reachPeRegisteredPayment:async()=>{calls.push('cart');listener({url:()=> 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts/current',ok:()=>true,request:()=>({method:()=> 'GET',headerValue:async()=>null})});return{payment};},
 causal:{createCausalOrderReadback:()=>({beforeSubmit:async()=>{calls.push('baseline');return new Set();},afterSubmit:async(_,options)=>{assert.equal(options.confirmedOrderCode,code);calls.push('readback');return newOrder?{orderCode:code}:null;}})},OrderConfirmationPage:class{async validateOrderCreated(){calls.push('receipt');return badReceipt?'other':code;}}};
 context.require = name => {
   assert.equal(name, '../../utils/qstSubmissionHold.cjs');
   return { submissionHold(market,environment,id) {
     assert.equal(market,'PE'); assert.equal(environment,'S2'); assert.equal(id,'SAM-25096');
     return {assertClear:()=>calls.push('clear'),begin:()=>calls.push('reserve'),confirmed:value=>{assert.equal(value,code);calls.push('release');}};
   }};
 };
 const source=fs.readFileSync('flows/pe/registeredCashOrder.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export async','async');
 const run=vm.runInNewContext(source+'\ncompletePeRegisteredCashOrder;',context);return{calls,run:()=>run(page,{environment:'S2',sku:'SKU',baseUrl:new URL('https://stg2.shop.samsung.com/pe/')})};
}
test('Cash requires a new causal order and matching receipt after exactly one native submission',async()=>{const f=fixture();assert.equal((await f.run()).confirmationValidated,true);assert.deepEqual(f.calls,['guard','clear','cart','select','baseline','journal','reserve','submit','candidate','receipt','readback','observe','confirm','release','detach']);});
test('the official Cash amount limit is enforced before submission',async()=>{for(const total of [0,10000.01]){const f=fixture({total});await assert.rejects(f.run(),/MAXIMUM/);assert.ok(!f.calls.includes('submit'));}});
test('a preliminary reference without a new order never confirms or retries',async()=>{const f=fixture({newOrder:false});await assert.rejects(f.run(),/NEW_ORDER_UNPROVEN/);assert.ok(!f.calls.includes('confirm'));assert.equal(f.calls.filter(x=>x==='submit').length,1);});
test('receipt failure retains only the preliminary reference without readback or another submission',async()=>{const f=fixture({badReceipt:true});await assert.rejects(f.run());assert.ok(f.calls.includes('candidate'));assert.ok(!f.calls.includes('readback'));assert.ok(!f.calls.includes('confirm'));assert.equal(f.calls.filter(x=>x==='submit').length,1);});
test('unresolved prior submission stops before cart access',async()=>{const f=fixture({blocked:true});await assert.rejects(f.run(),/UNRESOLVED/);assert.deepEqual(f.calls,['guard']);});
