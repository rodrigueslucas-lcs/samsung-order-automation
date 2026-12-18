const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
function fixture({ unresolved = false, captureError = false, newOrder = true, confirmationError = false,
  held = false, mode = 'pe-UPPMercadoCC' } = {}) {
  const events = [], code = 'PE261214-12345678';
  let responseListener;
  const page = { url: () => 'https://stg2.shop.samsung.com/pe/orderConfirmation', on(_, fn) { responseListener = fn; }, off() { events.push('detach'); }, context: () => ({ request: { get: async (_, options) => { assert.deepEqual(Object.keys(options.headers), ['authorization']); return { ok: () => true, json: async () => ({ entries: [{product:{code:'SKU'},quantity:1}],totalPrice:{value:100} }) }; } } }) };
  const expect = actual => ({ toContain: value => assert.ok(actual.includes(value)) });
  expect.poll = fn => ({ toBe: async value => assert.equal(fn(),value) });
  class Payment {
    async selectCreditCard(){events.push('select');this.selectedPeCreditMode=mode;}
    async fillCardData(){events.push('fill');}
    async validateCreditCardReady(){events.push('ready');}
    async placeOrderAndCapture(options){
      events.push('submit');
      assert.equal(options.peUpp, mode === 'pe-UPPMercadoCC');
      const path = '/tokocommercewebservices/v2/pe/users/current/carts/current/paymentmodes/';
      assert.match(path + mode + '/submitOrder', options.submitResponsePathPattern);
      assert.doesNotMatch(path + 'pe-rewardsPaymentMode/submitOrder', options.submitResponsePathPattern);
      if(captureError)throw Error('AMBIGUOUS_PROVIDER');
      return {orderCode:code,outcome:'CONFIRMATION'};
    }
  }
  const context = { test:{step:async(_,fn)=>fn()}, expect, MarketPaymentPage:Payment,
    orderHolds: { submissionHold(market, environment, id) {
      assert.deepEqual([market, environment, id], ['PE', 'S2', 'SAM-25095']);
      return {
        assertClear(){events.push('check-hold');if(held)throw Error('HELD');},
        begin(){events.push('hold');},
        confirmed(observed){assert.equal(observed,code);events.push('release');},
      };
    } },
    OrderConfirmationPage:class { async validateOrderCreated(){events.push('receipt');if(confirmationError)throw Error('NO_RECEIPT');return '261214-12345678';} },
    testData:{card:{}}, attempt:{ assertAvailable(){events.push('guard');if(unresolved)throw Error('UNRESOLVED');}, begin(){events.push('journal');return {observe(){events.push('observe');},confirm(){events.push('confirm');}}} },
    causal:{createCausalOrderReadback:()=>({beforeSubmit:async()=>{events.push('baseline');return new Set();},afterSubmit:async()=>{events.push('readback');return newOrder?{orderCode:code}:null;}})},
    reachPeRegisteredPayment:async()=>{events.push('cart');responseListener({url:()=> 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts/current',ok:()=>true,request:()=>({method:()=> 'GET',headerValue:async()=> 'fixture-authorization',allHeaders:async()=>({':authority':'unsupported-http2-header'})})});}, URL };
  const source=fs.readFileSync('flows/pe/registeredCardOrder.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export async function','async function');
  vm.runInNewContext(source+'\nthis.run=completePeRegisteredCardOrder;',context);
  return { events, run:()=>context.run(page,{environment:'S2',sku:'SKU',baseUrl:'https://stg2.shop.samsung.com/pe/'}) };
}
test('PE completion requires readiness, history baseline, one submission, causal readback and receipt before confirmation',async()=>{
  const f=fixture();const result=await f.run();assert.equal(result.confirmationValidated,true);assert.equal(result.confirmationPath,'/pe/orderConfirmation');
  assert.deepEqual(f.events,['guard','check-hold','cart','select','fill','ready','baseline','journal','hold','submit','readback','observe','receipt','confirm','release','detach']);
});
test('PE S2 checks retained holds before setup and refuses unidentified modes before submission',async()=>{
  const held=fixture({held:true});
  await assert.rejects(held.run(),/HELD/);
  assert.deepEqual(held.events,['guard','check-hold']);
  const unknown=fixture({mode:'pe-rewardsPaymentMode'});
  await assert.rejects(unknown.run(),/NATIVE_CREDIT_MODE_UNPROVEN/);
  assert.ok(!unknown.events.includes('journal') && !unknown.events.includes('submit'));
  const legacy=fixture({mode:'pe-mercadoCC'});
  assert.equal((await legacy.run()).paymentMode,'pe-mercadoCC');
});
test('an unresolved prior order stops before cart mutation',async()=>{const f=fixture({unresolved:true});await assert.rejects(f.run(),/UNRESOLVED/);assert.deepEqual(f.events,['guard']);});
test('provider ambiguity performs readback only and never retries or confirms',async()=>{const f=fixture({captureError:true});await assert.rejects(f.run(),/AMBIGUOUS_PROVIDER/);assert.equal(f.events.filter(x=>x==='submit').length,1);assert.ok(f.events.includes('observe'));assert.ok(!f.events.includes('confirm'));assert.equal(f.events.at(-1),'detach');});
test('a missing causal new order cannot become PASS from a captured reference',async()=>{const f=fixture({newOrder:false});await assert.rejects(f.run(),/NEW_ORDER_NOT_PROVEN/);assert.ok(!f.events.includes('confirm'));});
test('receipt failure retains observed order and never confirms or submits twice',async()=>{const f=fixture({confirmationError:true});await assert.rejects(f.run(),/NO_RECEIPT/);assert.ok(f.events.includes('observe'));assert.ok(!f.events.includes('confirm'));assert.equal(f.events.filter(x=>x==='submit').length,1);});
