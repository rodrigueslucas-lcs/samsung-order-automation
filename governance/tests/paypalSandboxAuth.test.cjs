const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough}=require('node:stream');
const {ensurePaypalSandboxBuyer}=require('../../utils/paypalSandboxAuth.cjs');
function launchWith(run,seen){return(executable,args,options)=>{
 seen.push({executable,args,options});const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();process.nextTick(()=>run(child));return child;
};}
test('isolated buyer authentication exposes only whitelisted status markers, never raw output or arguments',async()=>{
 const calls=[],progress=[];
 const result=await ensurePaypalSandboxBuyer({launch:launchWith(child=>{child.stdout.write('SYNTHETIC_PRIVATE_VALUE\nPAYPAL_BUYER_HUMAN_REQUIRED\nPAYPAL_BUYER_AUTH_READY\n');child.stderr.write('SYNTHETIC_PRIVATE_ERROR');child.emit('close',0);},calls),environment:{MX_QST_ENVIRONMENT:'S2'},onProgress:p=>progress.push(p)});
 assert.deepEqual(result,{provider:'PAYPAL_SANDBOX',ready:true});assert.deepEqual(progress,['PAYPAL_BUYER_HUMAN_REQUIRED','PAYPAL_BUYER_AUTH_READY']);
 assert.equal(calls[0].args.length,1);assert.match(calls[0].args[0],/scripts[\\/]paypal-sandbox-session\.cjs$/);assert.ok(!JSON.stringify(calls).includes('SYNTHETIC_PRIVATE'));
 assert.equal(calls[0].options.env.DEBUG,'');assert.equal(calls[0].options.env.PWDEBUG,'0');
});
test('exit zero without a positive READY never authorizes checkout',async()=>{
 await assert.rejects(ensurePaypalSandboxBuyer({launch:launchWith(child=>{child.stdout.write('HTTP 200\n');child.emit('close',0);},[]),onProgress:()=>{}}),/^Error: PAYPAL_BUYER_AUTH_NOT_READY_NO_ORDER_SUBMITTED$/);
});
test('process errors and failures cannot include credential-bearing child errors',async()=>{
 for(const fail of [child=>child.emit('error',Error('SYNTHETIC_PRIVATE_VALUE')),child=>{child.stderr.write('SYNTHETIC_PRIVATE_VALUE');child.emit('close',2);}]){
  await assert.rejects(ensurePaypalSandboxBuyer({launch:launchWith(fail,[]),onProgress:()=>{}}),error=>!error.message.includes('SYNTHETIC_PRIVATE_VALUE')&&error.message.startsWith('PAYPAL_BUYER_AUTH_'));
 }
});
