const fs=require('node:fs'),path=require('node:path');
const guards=require('./destructiveGuards');
const approved={CO:{id:'SAM-24915',amount:1},CL:{id:'SAM-24825',amount:50}};
function scope(market,environment){if(environment!=='S2'||!approved[market])throw Error('REWARDS_APPROVED_S2_SCOPE_REQUIRED');return{market,environment,...approved[market]};}
function filename(s){return path.resolve('playwright/.auth',`rewards-order-attempt-${s.market.toLowerCase()}-s2-${s.id}.json`);}
function assertRewardsOrderAvailable(market,environment,{io=fs}={}){
 const s=scope(market,environment),file=filename(s);if(!io.existsSync(file))return s;
 let record;try{record=JSON.parse(io.readFileSync(file,'utf8'));}catch{throw Error('REWARDS_ATTEMPT_UNREADABLE_NO_RETRY');}
 if(record.market!==market||record.environment!==environment||record.id!==s.id||record.amount!==s.amount)throw Error('REWARDS_ATTEMPT_IDENTITY_MISMATCH_NO_RETRY');
 throw Error(record.status==='CONFIRMED'?'REWARDS_ORDER_AUTHORIZATION_ALREADY_CONSUMED':'AMBIGUOUS_REWARDS_ATTEMPT_RECONCILE_BEFORE_CART_OR_SUBMIT');
}
function beginRewardsOrderAttempt(page,market,{io=fs,env=process.env,now=()=>new Date().toISOString()}={}){
 const s=assertRewardsOrderAvailable(market,'S2',{io}),u=new URL(page.url());
 if(u.username||u.password||u.origin!=='https://stg2.shop.samsung.com'||u.pathname!==`/${market.toLowerCase()}/checkout/one`||u.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('REWARDS_APPROVED_S2_PAYMENT_REQUIRED');
 guards.requirePaymentSubmitOptIn(env);guards.requireOptIn('ALLOW_REWARDS_REDEEM','Rewards redemption',env);
 const file=filename(s);io.mkdirSync(path.dirname(file),{recursive:true});let record={...s,status:'REDEEMING',at:now()};
 try{io.writeFileSync(file,JSON.stringify(record),{flag:'wx'});}catch(e){if(e.code==='EEXIST')throw Error('AMBIGUOUS_REWARDS_ATTEMPT_RECONCILE_BEFORE_CART_OR_SUBMIT');throw e;}
 return controlAttempt(s,file,record,{io,now});
}
function controlAttempt(s,file,record,{io,now}){
 const market=s.market;
 const persist=next=>{io.writeFileSync(file,JSON.stringify(next));record=next;};
 const order=code=>{if(!new RegExp(`^${market}\\d{6}-\\d{8}(?:_\\d+)?$`).test(code))throw Error('REWARDS_CAUSAL_ORDER_REQUIRED');return code;};
 return{
  redeemed(proof){
   if(record.status!=='REDEEMING'||!proof||!['balanceBefore','balanceAfter','remainingBefore','remainingAfter'].every(k=>Number.isSafeInteger(proof[k]))||proof.balanceBefore<=s.amount||proof.balanceAfter<=0||proof.balanceBefore-proof.balanceAfter!==s.amount||proof.remainingAfter<=0||proof.remainingBefore-proof.remainingAfter!==s.amount)throw Error('REWARDS_MINIMUM_BALANCE_AND_REMAINDER_PROOF_REQUIRED');
   persist({...record,status:'REDEEMED',proof:Object.fromEntries(['balanceBefore','balanceAfter','remainingBefore','remainingAfter'].map(k=>[k,proof[k]]))});
  },
  submitting(){if(record.status!=='REDEEMED')throw Error('REWARDS_REDEMPTION_MUST_BE_PROVEN_BEFORE_CARD_SUBMIT');persist({...record,status:'SUBMITTING'});},
  observe(code){order(code);if(!['SUBMITTING','OBSERVED_ORDER'].includes(record.status)||record.orderCode&&record.orderCode!==code)throw Error('REWARDS_CAUSAL_ORDER_MISMATCH');persist({...record,status:'OBSERVED_ORDER',orderCode:code});},
  confirm(code){order(code);if(record.status!=='OBSERVED_ORDER'||record.orderCode!==code)throw Error('REWARDS_CAUSAL_ORDER_MISMATCH');persist({...record,status:'CONFIRMED',confirmedAt:now()});},
 };
}
function resumeRedeemedRewardsAttempt(page,market,proof,{io=fs,env=process.env,now=()=>new Date().toISOString()}={}){
 const s=scope(market,'S2'),u=new URL(page.url());
 if(u.username||u.password||u.origin!=='https://stg2.shop.samsung.com'||u.pathname!==`/${market.toLowerCase()}/checkout/one`||u.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('REWARDS_APPROVED_S2_PAYMENT_REQUIRED');
 guards.requirePaymentSubmitOptIn(env);guards.requireOptIn('ALLOW_REWARDS_REDEEM','Rewards redemption',env);
 const file=filename(s);let record;try{record=JSON.parse(io.readFileSync(file,'utf8'));}catch{throw Error('REWARDS_ATTEMPT_UNREADABLE_NO_RETRY');}
 if(record.market!==market||record.environment!==s.environment||record.id!==s.id||record.amount!==s.amount)throw Error('REWARDS_ATTEMPT_IDENTITY_MISMATCH_NO_RETRY');
 // This is continuation before a card submission, never a payment retry or a
 // second redemption. An observed/submitting/confirmed order remains blocked.
 const prior=record.proof;
 if(record.status!=='REDEEMED'||record.orderCode||!prior||!proof||
  !['balanceBefore','balanceAfter','remainingBefore','remainingAfter'].every(k=>Number.isSafeInteger(prior[k]))||
  prior.balanceBefore-prior.balanceAfter!==s.amount||prior.remainingBefore-prior.remainingAfter!==s.amount||prior.balanceAfter<=0||prior.remainingAfter<=0||
  !['balanceAfter','remainingAfter'].every(k=>Number.isSafeInteger(proof[k])&&proof[k]===prior[k]))throw Error('REWARDS_REDEEMED_RESUME_PROOF_REQUIRED_NO_RETRY');
 return controlAttempt(s,file,record,{io,now});
}
// A confirmed local journal consumes the one-shot authorization before cart
// preparation. A fresh CI workspace has no journal and can still run preflight.
function confirmedAttempt(market,environment,options){
 try {assertRewardsOrderAvailable(market,environment,options);return false;}
 catch(error){
  if(error.message==='REWARDS_ORDER_AUTHORIZATION_ALREADY_CONSUMED')return true;
  throw error;
 }
}
function previousControlledOrder(market,environment,env=process.env){
 const s=scope(market,environment);
 if(env.ALLOW_REWARDS_REDEEM==='1')return null;
 const row=require('../governance/qst-implementation.json').cases.find(c=>c.id===s.id&&c.market===market);
 const run=row?.currentRuntime;
 if(run?.status!=='PASS'||!/^AUTHORIZED_CONTROLLED_E2E(?:_PLUS_READONLY_API_RECONCILIATION)?$/.test(run.verificationType))return null;
 return new RegExp('^'+market+'[0-9]{6}-[0-9]{8}(?:_[0-9]+)?$').test(run.orderCode)?run.orderCode:null;
}

function localRewards(s, priorCode, env, io) {
 const orders = require('./localSamOrder.cjs');
 if (!orders.runId(s.market,s.environment,s.id,env)) return null;
 const known = require('../governance/qst-implementation.json').cases.find(c=>c.id===s.id).currentRuntime;
 if (known.status!=='PASS'||known.orderCode!==priorCode||env.CO_REWARDS_RESUME_AT)
   throw Error('LOCAL_REWARDS_BASELINE_REQUIRED');
 const file = orders.journal(filename(s),s.market,s.environment,s.id,env);
 if (s.market==='CL' && env.CL_REWARDS_RESUME_AT) {
   const record=JSON.parse(io.readFileSync(file,'utf8'));
   if(record.status!=='REDEEMED'||record.orderCode||record.at!==env.CL_REWARDS_RESUME_AT||
      record.market!==s.market||record.environment!==s.environment||record.id!==s.id||
      record.amount!==s.amount||record.priorCode!==priorCode||!record.proof||!record.before||
      !record.sku||!record.cartCode)throw Error('CL_FOLLOWUP_NOT_REDEEMED_NO_RETRY');
   return {file,priorCode,s,record};
 }
 if(io.existsSync(file))throw Error('LOCAL_REWARDS_ALREADY_STARTED_NO_RETRY');
 return {file,priorCode,s};
}
// One explicit follow-up to a confirmed CO order. Keep both journals, including
// an interrupted attempt. Never derive a new authorization from the latest run.
function coFollowup({io=fs,env=process.env}={}){
 const s=scope('CO','S2');
 const priorCode=env.CO_REWARDS_AFTER_ORDER;
 if(env.CO_QST_TARGET_IDS!==s.id||env.CO_QST_ENVIRONMENT!=='S2'||env.TEST_MARKET!=='CO'||
    env.TEST_STORE!=='BASE_STORE'||!/^CO\d{6}-\d{8}$/.test(priorCode||''))throw Error('CO_SINGLE_REWARDS_SCOPE_REQUIRED');
 guards.requireOptIn('ALLOW_ORDER_SUBMIT','Order submit',env);
 guards.requirePaymentSubmitOptIn(env);
 guards.requireOptIn('ALLOW_REWARDS_REDEEM','Rewards redemption',env);
 const local=localRewards(s,priorCode,env,io);if(local)return local;
 if(!confirmedAttempt('CO','S2',{io}))throw Error('CO_PRIOR_CONFIRMATION_REQUIRED');
 const original=filename(s);
 const prior=JSON.parse(io.readFileSync(original,'utf8'));
 if(prior.orderCode!==priorCode||prior.status!=='CONFIRMED')throw Error('CO_PRIOR_CONFIRMATION_REQUIRED');
 const file=original.replace(/\.json$/, '-after-'+priorCode+'.json');
 if(env.CO_REWARDS_RESUME_AT){
   const record=JSON.parse(io.readFileSync(file,'utf8'));
   if(record.status!=='REDEEMED'||record.orderCode||record.at!==env.CO_REWARDS_RESUME_AT||
      record.market!==s.market||record.environment!==s.environment||record.id!==s.id||
      record.amount!==s.amount||record.priorCode!==priorCode||!record.proof)
     throw Error('CO_FOLLOWUP_NOT_REDEEMED_NO_RETRY');
   return {file,priorCode,s,record};
 }
 if(io.existsSync(file))throw Error('CO_FOLLOWUP_ALREADY_STARTED_NO_RETRY');
 return {file,priorCode,s};
}
function beginCoFollowup(page,options={}){
 const {io=fs,now=()=>new Date().toISOString()}=options;
 const {file,s,priorCode,record:existing}=coFollowup(options);
 const u=new URL(page.url());
 if(u.username||u.password||u.origin!=='https://stg2.shop.samsung.com'||u.pathname!=='/co/checkout/one'||u.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('REWARDS_APPROVED_S2_PAYMENT_REQUIRED');
 if(existing){
   const proof=existing.proof;
   if(!options.resume||!['balanceBefore','balanceAfter','remainingBefore','remainingAfter'].every(k=>
      Number.isSafeInteger(proof[k])&&proof[k]>0&&proof[k]===options.resume[k])||
      proof.balanceBefore-proof.balanceAfter!==1||proof.remainingBefore-proof.remainingAfter!==1)
     throw Error('CO_REWARDS_RESUME_MISMATCH');
   return controlAttempt(s,file,existing,{io,now});
 }
 if(options.resume)throw Error('CO_REWARDS_RESUME_MISMATCH');
 const record={...s,priorCode,status:'REDEEMING',at:now(),before:options.before,sku:options.sku,cartCode:options.cartCode};
 io.writeFileSync(file,JSON.stringify(record),{flag:'wx',mode:0o600});
 return controlAttempt(s,file,record,{io,now});
}

// A new explicit CL grant is tied to the exact previously confirmed order.
// Never reuse the original file or resume after a possible financial click.
function clFollowup({io=fs,env=process.env}={}) {
 const s=scope('CL','S2'),priorCode=env.CL_REWARDS_AFTER_ORDER;
 if(env.CL_QST_TARGET_IDS!==s.id||env.CL_QST_ENVIRONMENT!=='S2'||env.TEST_MARKET!=='CL'||
    env.TEST_STORE!=='BASE_STORE'||!/^CL\d{6}-\d{8}(?:_\d+)?$/.test(priorCode||''))
   throw Error('CL_SINGLE_REWARDS_SCOPE_REQUIRED');
 guards.requireOptIn('ALLOW_ORDER_SUBMIT','Order submit',env);
 guards.requirePaymentSubmitOptIn(env);
 guards.requireOptIn('ALLOW_REWARDS_REDEEM','Rewards redemption',env);
 const local=localRewards(s,priorCode,env,io);if(local)return local;
 if(!confirmedAttempt('CL','S2',{io}))throw Error('CL_PRIOR_CONFIRMATION_REQUIRED');
 const original=filename(s), prior=JSON.parse(io.readFileSync(original,'utf8'));
 if(prior.orderCode!==priorCode||prior.status!=='CONFIRMED')throw Error('CL_PRIOR_CONFIRMATION_REQUIRED');
 const file=original.replace(/\.json$/, '-after-'+priorCode+'.json');
 if(io.existsSync(file))throw Error('CL_FOLLOWUP_ALREADY_STARTED_NO_RETRY');
 return {file,priorCode,s};
}
function beginClFollowup(page,{io=fs,env=process.env,now=()=>new Date().toISOString(),before,sku,cartCode}={}) {
 const {file,priorCode,s,record:existing}=clFollowup({io,env});
 const u=new URL(page.url());
 if(u.username||u.password||u.origin!=='https://stg2.shop.samsung.com'||u.pathname!=='/cl/checkout/one'||
    u.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('REWARDS_APPROVED_S2_PAYMENT_REQUIRED');
 if(!cartCode||!sku||![before?.balance,before?.remaining].every(v=>Number.isSafeInteger(v)&&v>s.amount))
   throw Error('CL_REWARDS_BASELINE_REQUIRED');
 if(existing){
   if(existing.cartCode!==cartCode||existing.sku!==sku||existing.before.balance!==before.balance||
      existing.before.remaining!==before.remaining)throw Error('CL_REWARDS_RESUME_MISMATCH');
   return controlAttempt(s,file,existing,{io,now});
 }
 const record={...s,priorCode,status:'REDEEMING',at:now(),before,sku,cartCode};
 io.writeFileSync(file,JSON.stringify(record),{flag:'wx',mode:0o600});
 return controlAttempt(s,file,record,{io,now});
}
module.exports={clFollowup,beginClFollowup,coFollowup,beginCoFollowup,assertRewardsOrderAvailable,confirmedAttempt,previousControlledOrder,beginRewardsOrderAttempt,resumeRedeemedRewardsAttempt};
