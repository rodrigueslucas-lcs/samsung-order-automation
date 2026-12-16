const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
function fixture({blocked=false,missingCode=false,bankError=false,foreign=false,badReceipt=false}={}){
 const calls=[],code='PE261214-12345678',config={environment:'S2',baseUrl:new URL('https://stg2.shop.samsung.com/pe/')};
 let url=foreign?'https://www.safetypay.com/':'https://sandbox-gateway.safetypay.com/';
 const gateway={url:()=>url},journal={candidate(){calls.push('candidate');},observe(){calls.push('observe');},confirm(){calls.push('confirm');}};
 const sandbox={URL,test:{step:async(_,f)=>f()},expect:value=>({toContain:expected=>assert.ok(value.includes(expected))}),orderAttempt:{assertAvailable(_,options){assert.equal(options.id,'SAM-25097');calls.push('guard');if(blocked)throw Error('UNRESOLVED');},begin(){calls.push('journal');return journal;}},
  reachPeGuestPayment:async()=>{calls.push('guest');return{payment:{selectBancaPorInternet:async()=>calls.push('select'),submitSelectedPaymentMode:async()=>{calls.push('submit');return{orderCode:missingCode?null:code,type:'POPUP'};}}};},
  safetyPay:{resolvePePaymentOutcomePage:async()=>gateway,completePeSafetyPaySandbox:async()=>{calls.push('bank');if(bankError)throw Error('BANK_AMBIGUOUS');url='https://stg2.shop.samsung.com/pe/orderConfirmation';}},
  OrderConfirmationPage:class{async validateOrderCreated(){calls.push('receipt');return badReceipt?'wrong':'261214-12345678';}}};
 sandbox.require = name => {
   assert.equal(name, '../../utils/qstSubmissionHold.cjs');
   return { submissionHold(market,environment,id) {
     assert.equal(market,'PE'); assert.equal(environment,'S2'); assert.equal(id,'SAM-25097');
     return {assertClear:()=>calls.push('clear'),begin:()=>calls.push('reserve'),confirmed:value=>{assert.equal(value,code);calls.push('release');}};
   }};
 };
 const source=fs.readFileSync('flows/pe/internetBankingOrder.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export async','async');
 const run=vm.runInNewContext(source+'\ncompletePeInternetBankingOrder;',sandbox);return{calls,run:()=>run({},config)};
}
test('Internet Banking completes one genuine sandbox operation and matching Samsung receipt',async()=>{const f=fixture();const proof=await f.run();assert.equal(proof.confirmationValidated,true);assert.deepEqual(f.calls,['guard','clear','guest','select','journal','reserve','submit','candidate','bank','receipt','observe','confirm','release']);});
test('unresolved attempt prevents cart creation',async()=>{const f=fixture({blocked:true});await assert.rejects(f.run(),/UNRESOLVED/);assert.deepEqual(f.calls,['guard']);});
test('a missing or foreign provider result cannot become confirmation',async()=>{for(const options of [{missingCode:true},{foreign:true}]){const f=fixture(options);await assert.rejects(f.run());assert.ok(!f.calls.includes('confirm'));assert.ok(!f.calls.includes('bank'));assert.equal(f.calls.filter(x=>x==='submit').length,1);}});
test('an ambiguous bank operation retains its reference and never retries',async()=>{const f=fixture({bankError:true});await assert.rejects(f.run(),/BANK_AMBIGUOUS/);assert.ok(f.calls.includes('candidate'));assert.ok(!f.calls.includes('confirm'));assert.equal(f.calls.filter(x=>x==='bank').length,1);});
test('a receipt for a different order is rejected',async()=>{const f=fixture({badReceipt:true});await assert.rejects(f.run());assert.ok(!f.calls.includes('confirm'));});
