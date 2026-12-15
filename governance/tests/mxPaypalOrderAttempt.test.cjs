const test=require('node:test'),assert=require('node:assert/strict');const guard=require('../../utils/mxPaypalOrderAttempt.cjs');
const config={environment:'S2',baseUrl:new URL('https://stg2.shop.samsung.com/mx/')},env={ALLOW_PAYMENT_SUBMIT:'1'};

test('provider generic-error and an unexpected login never count as ready or authorize another purchase',()=>{
 assert.equal(guard.checkoutPhase('https://www.sandbox.paypal.com/pay/generic-error',{planVisible:true}),'PROVIDER_ERROR');
 assert.equal(guard.checkoutPhase('https://www.sandbox.paypal.com/checkoutnow',{emailVisible:true,planVisible:true}),'LOGIN_REQUIRED');
 assert.equal(guard.checkoutPhase('https://www.sandbox.paypal.com/checkoutnow',{planVisible:true}),'READY');
 assert.equal(guard.checkoutPhase('https://www.sandbox.paypal.com/checkoutnow'),'WAIT');
 assert.throws(()=>guard.checkoutPhase('https://www.paypal.com/checkoutnow',{planVisible:true}),/SANDBOX_REQUIRED/);
});

test('sandbox state retains parent-domain PayPal authentication without importing a Samsung cart',()=>{
 const state=guard.providerState({cookies:[{domain:'.paypal.com'},{domain:'.sandbox.paypal.com'},{domain:'.samsung.com'},{domain:'paypal.com.evil.example'}],origins:[{origin:'https://www.sandbox.paypal.com'},{origin:'https://stg2.shop.samsung.com'}]});
 assert.deepEqual(state.cookies.map(c=>c.domain),['.paypal.com','.sandbox.paypal.com']);
 assert.deepEqual(state.origins.map(o=>o.origin),['https://www.sandbox.paypal.com']);
});
test('single-payment quote reconciles native PayPal discount against the Samsung amount',()=>{
 assert.deepEqual(guard.singlePaymentPlan('1x\n$22,499.10\n$22,499.10Total\nAhorre $2,499.90',24999),{amount:22499.1,savings:2499.9,merchantTotal:24999,currency:'MXN',installments:1});
 for(const value of ['3x $8,333.00 $24,999.00Total','1x $22,499.10 $22,499.10Total Ahorre $1.00','1x $0.00 $0.00Total'])assert.throws(()=>guard.singlePaymentPlan(value,24999));
});
test('a preliminary order code cannot be confirmed before buyer approval',()=>{
 const a=guard.begin({url:()=> 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_PAYMENT'},config,{io:memory(),env});
 assert.throws(()=>a.observe('MX261214-12345678'),/BUYER_APPROVAL/);
});
function memory(){let value;return{existsSync:()=>value!==undefined,mkdirSync(){},writeFileSync(_file,text,options){if(options?.flag==='wx'&&value!==undefined)throw Error('EEXIST');value=text;},readFileSync:()=>value,record:()=>JSON.parse(value)};}
test('PayPal rejects production, S1, wrong market and missing payment permission',()=>{for(const patch of [{environment:'S1'},{baseUrl:new URL('https://shop.samsung.com/mx/')},{baseUrl:new URL('https://stg2.shop.samsung.com/pe/')}])assert.throws(()=>guard.assertAvailable({...config,...patch},{io:memory(),env}));assert.throws(()=>guard.assertAvailable(config,{io:memory(),env:{}}));});
test('unresolved and confirmed attempts both prevent an accidental new purchase',()=>{const io=memory();const a=guard.begin({url:()=> 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_PAYMENT'},config,{io,env});assert.throws(()=>guard.assertAvailable(config,{io,env}),/EXISTING_ATTEMPT/);a.provider('https://www.sandbox.paypal.com/checkoutnow');a.approval();a.observe('MX261214-12345678');a.confirm('MX261214-12345678');assert.throws(()=>guard.assertAvailable(config,{io,env}),/EXISTING_ATTEMPT/);});
test('sandbox origin verification happens before credentials or payment approval',()=>{for(const url of ['https://www.paypal.com/checkoutnow','https://www.sandbox.paypal.com.evil.example/','http://www.sandbox.paypal.com/'])assert.throws(()=>guard.requireSandboxPage(url));assert.doesNotThrow(()=>guard.requireSandboxPage('https://www.sandbox.paypal.com/checkoutnow'));});
test('provider approval is single-shot and exact order identity is mandatory',()=>{const io=memory(),a=guard.begin({url:()=> 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_PAYMENT'},config,{io,env});assert.throws(()=>a.approval());a.provider('https://www.sandbox.paypal.com/checkoutnow');a.approval();assert.throws(()=>a.approval());a.observe('MX261214-12345678');assert.throws(()=>a.confirm('MX261214-87654321'));a.confirm('MX261214-12345678');assert.equal(io.record().status,'CONFIRMED');});
