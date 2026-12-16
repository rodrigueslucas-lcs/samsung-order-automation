const test=require('node:test'),assert=require('node:assert/strict');const guard=require('../../utils/mxPaypalOrderAttempt.cjs');
const config={environment:'S2',baseUrl:new URL('https://stg2.shop.samsung.com/mx/')},env={ALLOW_PAYMENT_SUBMIT:'1'};

test('only the exact PayPal shared submission hold is a blocked attempt',()=>{
 const message='BLOCKED: MX SAM-25004 prior submission requires reconciliation before another order';
 assert.equal(guard.isAttemptBlocked(Error(message)),true);
 for(const other of [message.replace('MX','CO'),message.replace('25004','25002'),message+' timeout','BLOCKED: MX','MX_PAYPAL_S2_BASE_SCOPE_REQUIRED']){
  assert.equal(guard.isAttemptBlocked(Error(other)),false);
 }
});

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
function memory(){
 const files=new Map(),dirs=new Set();
 let active;
 return {
  existsSync:file=>files.has(file)||dirs.has(file),
  mkdirSync(file,options){if(dirs.has(file)&&!options?.recursive){const e=Error('EEXIST');e.code='EEXIST';throw e;}dirs.add(file);},
  rmdirSync(file){dirs.delete(file);},
  writeFileSync(file,text,options){if(options?.flag==='wx'&&files.has(file))throw Error('EEXIST');files.set(file,text);if(file.endsWith('mx-s2-paypal-SAM-25004.json'))active=file;},
  readFileSync:file=>files.get(file),
  unlinkSync:file=>files.delete(file),
  record:()=>JSON.parse(files.get(active)),
  archives:()=>[...files.entries()].filter(([file])=>file.includes('paypal-attempt-history')).map(([,value])=>JSON.parse(value))
 };
}
test('PayPal rejects production, S1, wrong market and missing payment permission',()=>{for(const patch of [{environment:'S1'},{baseUrl:new URL('https://shop.samsung.com/mx/')},{baseUrl:new URL('https://stg2.shop.samsung.com/pe/')}])assert.throws(()=>guard.assertAvailable({...config,...patch},{io:memory(),env}));assert.throws(()=>guard.assertAvailable(config,{io:memory(),env:{}}));});
test('sandbox origin verification happens before credentials or payment approval',()=>{for(const url of ['https://www.paypal.com/checkoutnow','https://www.sandbox.paypal.com.evil.example/','http://www.sandbox.paypal.com/'])assert.throws(()=>guard.requireSandboxPage(url));assert.doesNotThrow(()=>guard.requireSandboxPage('https://www.sandbox.paypal.com/checkoutnow'));});
test('provider approval is single-shot and exact order identity is mandatory',()=>{const io=memory(),a=guard.begin({url:()=> 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_PAYMENT'},config,{io,env});assert.throws(()=>a.approval());a.provider('https://www.sandbox.paypal.com/checkoutnow');a.approval();assert.throws(()=>a.approval());a.observe('MX261214-12345678');assert.throws(()=>a.confirm('MX261214-87654321'));a.confirm('MX261214-12345678');assert.equal(io.record().status,'CONFIRMED');});

const paymentPage={url:()=> 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_PAYMENT'};
test('confirmed attempt is archived once and the next authorized run gets a separate identity',()=>{
 const io=memory(),a=guard.begin(paymentPage,config,{io,env});
 assert.throws(()=>guard.assertAvailable(config,{io,env}),/EXISTING_ATTEMPT/);
 a.provider('https://www.sandbox.paypal.com/checkoutnow');
 assert.throws(()=>guard.begin(paymentPage,config,{io,env}),/EXISTING_ATTEMPT/);
 a.approval();a.observe('MX261214-12345678');a.confirm('MX261214-12345678');
 const first=io.record();assert.doesNotThrow(()=>guard.assertAvailable(config,{io,env}));
 assert.equal(io.archives().length,0);
 guard.begin(paymentPage,config,{io,env});
 assert.deepEqual(io.archives(),[first]);
 assert.notEqual(io.record().attemptId,first.attemptId);
 assert.equal(io.record().status,'SUBMITTING');
 assert.throws(()=>guard.begin(paymentPage,config,{io,env}),/EXISTING_ATTEMPT/);
});
test('approval-submitting and observed-order states remain blocked',()=>{
 const io=memory(),a=guard.begin(paymentPage,config,{io,env});
 a.provider('https://www.sandbox.paypal.com/checkoutnow');a.approval();
 assert.throws(()=>guard.begin(paymentPage,config,{io,env}),/EXISTING_ATTEMPT/);
 a.observe('MX261214-12345678');
 assert.throws(()=>guard.begin(paymentPage,config,{io,env}),/EXISTING_ATTEMPT/);
});
test('corrupt and incomplete confirmed records fail closed',()=>{
 const io=memory(),file=guard.attemptPath(config);
 io.writeFileSync(file,'invalid');assert.throws(()=>guard.assertAvailable(config,{io,env}),/EXISTING_ATTEMPT/);
 io.writeFileSync(file,JSON.stringify({id:'SAM-25004',market:'MX',environment:'S2',status:'CONFIRMED'}));
 assert.throws(()=>guard.assertAvailable(config,{io,env}),/EXISTING_ATTEMPT/);
});
test('exclusive journal lock blocks overlapping begin operations',()=>{
 const io=memory();io.mkdirSync(guard.attemptPath(config)+'.lock');
 assert.throws(()=>guard.begin(paymentPage,config,{io,env}),/JOURNAL_BUSY/);
 assert.equal(guard.isAttemptBlocked(Error('MX_PAYPAL_ATTEMPT_JOURNAL_BUSY')),true);
});

test('operator reconciliation requires exact identity and both independent attestations',()=>{
 const io=memory(),a=guard.begin(paymentPage,config,{io,env});
 a.provider('https://www.sandbox.paypal.com/checkoutnow');
 const at=guard.attemptStatus(config,{io}).at;
 const options={at,providerEvidence:'provider-terminal.json',commerceEvidence:'commerce-readback.json',noActiveRun:true,providerTerminalUnpaid:true,commerceNoFinalOrder:true};
 assert.throws(()=>guard.reconcileUnapproved(config,{...options,commerceNoFinalOrder:false},{io}),/EVIDENCE_REQUIRED/);
 assert.throws(()=>guard.reconcileUnapproved(config,{...options,at:'wrong'},{io}),/IDENTITY_REQUIRED/);
 assert.equal(guard.attemptStatus(config,{io}).status,'PROVIDER_PENDING');
 assert.equal(guard.reconcileUnapproved(config,options,{io}).status,'RECONCILED_NO_PAYMENT');
 assert.equal(io.archives()[0].reconciliation.method,'OPERATOR_ATTESTED');
 assert.equal(io.archives()[0].status,'PROVIDER_PENDING');
 assert.throws(()=>a.approval(),/EXISTING_ATTEMPT/);
 assert.equal(guard.attemptStatus(config,{io}).status,'AVAILABLE');
 guard.begin(paymentPage,config,{io,env});
 assert.equal(guard.attemptStatus(config,{io}).status,'SUBMITTING');
});
test('operator unapproved reconciliation never releases an approval-submitting attempt',()=>{
 const io=memory(),a=guard.begin(paymentPage,config,{io,env});
 a.provider('https://www.sandbox.paypal.com/checkoutnow');a.approval();
 const status=guard.attemptStatus(config,{io});
 assert.equal(status.approvalRecorded,true);
 assert.equal(Object.hasOwn(status,'providerUrl'),false);
 assert.throws(()=>guard.reconcileUnapproved(config,{at:status.at,providerEvidence:'provider.json',commerceEvidence:'commerce.json',noActiveRun:true,providerTerminalUnpaid:true,commerceNoFinalOrder:true},{io}),/IDENTITY_REQUIRED/);
 assert.equal(io.archives().length,0);
});
