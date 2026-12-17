const fs=require('node:fs'),path=require('node:path');
const {requirePaymentSubmitOptIn}=require('./destructiveGuards');
function attemptPath(config,env=process.env){const u=new URL(config.baseUrl);if(config.environment!=='S2'||u.origin!=='https://stg2.shop.samsung.com'||u.pathname!=='/mx/')throw Error('MX_PAYPAL_S2_BASE_SCOPE_REQUIRED');return require('./localSamOrder.cjs').journal(path.resolve('playwright/.auth/mx-s2-paypal-SAM-25004.json'),'MX','S2','SAM-25004',env);}
const crypto=require('node:crypto');
const BLOCKED='MX_PAYPAL_EXISTING_ATTEMPT_RECONCILE_BEFORE_ANOTHER_ORDER';
const BUSY='MX_PAYPAL_ATTEMPT_JOURNAL_BUSY';
function readAttempt(file,io){
 if(!io.existsSync(file))return null;
 let record;try{record=JSON.parse(io.readFileSync(file,'utf8'));}catch{throw Error(BLOCKED);}
 if(!record||record.id!=='SAM-25004'||record.market!=='MX'||record.environment!=='S2')throw Error(BLOCKED);
 return record;
}
function confirmed(record){
 return record?.status==='CONFIRMED'&&Boolean(record.approvalAt)&&Boolean(record.confirmedAt)&&/^MX\d{6}-\d{8}(?:_\d+)?$/.test(record.orderCode||'');
}
function assertAvailable(config,{io=fs,env=process.env}={}){
 requirePaymentSubmitOptIn(env);
 const record=readAttempt(attemptPath(config,env),io);
 if(record&&!confirmed(record))throw Error(BLOCKED);
}
// The shared Jenkins hold is checked before the local journal. Both must
// prevent a second submission and reach Playwright as a blocked attempt.
function isAttemptBlocked(error){
 return [BLOCKED,BUSY,'BLOCKED: MX SAM-25004 prior submission requires reconciliation before another order'].includes(error?.message);
}
function withJournalLock(file,io,action){
 io.mkdirSync(path.dirname(file),{recursive:true});
 const lock=file+'.lock';
 try{io.mkdirSync(lock);}catch(error){if(error.code==='EEXIST')throw Error(BUSY);throw error;}
 try{return action();}finally{io.rmdirSync(lock);}
}
function archiveAttempt(file,record,io){
 const archive=path.join(path.dirname(file),'paypal-attempt-history');
 io.mkdirSync(archive,{recursive:true});
 const destination=path.join(archive,'SAM-25004-'+crypto.randomUUID()+'.json');
 // Write the complete protected record before releasing the active slot.
 io.writeFileSync(destination,JSON.stringify(record,null,2),{flag:'wx',mode:0o600});
 io.unlinkSync(file);
}
function attemptStatus(config,{io=fs}={}){
 const record=readAttempt(attemptPath(config),io);
 if(!record)return {status:'AVAILABLE'};
 return {status:record.status,at:record.at,approvalRecorded:Boolean(record.approvalAt),orderCode:record.orderCode||null,reusable:confirmed(record)};
}
// An operator may close only an unapproved attempt after independently
// verifying a terminal unpaid provider outcome and no finalized commerce order.
// Evidence references are attestations, not automatic provider verification.
function reconcileUnapproved(config,{at,providerEvidence,commerceEvidence,noActiveRun=false,providerTerminalUnpaid=false,commerceNoFinalOrder=false},{io=fs}={}){
 const file=attemptPath(config);
 const reference=value=>typeof value==='string'&&/^[A-Za-z0-9_.:/-]{3,200}$/.test(value)&&!value.includes('://');
 if(!at||!reference(providerEvidence)||!reference(commerceEvidence)||!noActiveRun||!providerTerminalUnpaid||!commerceNoFinalOrder)throw Error('PAYPAL_RECONCILIATION_EVIDENCE_REQUIRED');
 return withJournalLock(file,io,()=>{
  const record=readAttempt(file,io);
  if(!record||record.at!==at||!['SUBMITTING','PROVIDER_PENDING'].includes(record.status)||record.approvalAt||record.orderCode||record.confirmedAt)throw Error('PAYPAL_UNAPPROVED_ATTEMPT_IDENTITY_REQUIRED');
  archiveAttempt(file,{...record,reconciliation:{outcome:'RECONCILED_NO_PAYMENT',method:'OPERATOR_ATTESTED',providerEvidence,commerceEvidence,at:new Date().toISOString(),noActiveRun:true,providerTerminalUnpaid:true,commerceNoFinalOrder:true}},io);
  return {status:'RECONCILED_NO_PAYMENT',at:record.at};
 });
}
function begin(page,config,{io=fs,env=process.env}={}){
 requirePaymentSubmitOptIn(env);
 const file=attemptPath(config,env);
 const u=new URL(page.url());if(u.origin!=='https://stg2.shop.samsung.com'||u.pathname!=='/mx/checkout/one'||u.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('MX_PAYPAL_NATIVE_PAYMENT_ROUTE_REQUIRED');
 let record;
 withJournalLock(file,io,()=>{
  assertAvailable(config,{io,env});
  const previous=readAttempt(file,io);
  if(previous)archiveAttempt(file,previous,io);
  record={id:'SAM-25004',market:'MX',environment:'S2',attemptId:crypto.randomUUID(),status:'SUBMITTING',at:new Date().toISOString()};
  io.writeFileSync(file,JSON.stringify(record),{flag:'wx',mode:0o600});
 });
 const write=next=>withJournalLock(file,io,()=>{
  const current=readAttempt(file,io);
  if(!current||current.attemptId!==record.attemptId||current.status!==record.status)throw Error(BLOCKED);
  io.writeFileSync(file,JSON.stringify(next,null,2),{mode:0o600});
  record=next;
 });
 return{
  provider(url){if(record.status!=='SUBMITTING')throw Error('PAYPAL_PROVIDER_ALREADY_RECORDED');requireSandboxPage(url);write({...record,status:'PROVIDER_PENDING',providerUrl:url});},
  approval(){if(record.status!=='PROVIDER_PENDING')throw Error('PAYPAL_APPROVAL_ALREADY_SUBMITTED_OR_UNPROVEN');write({...record,status:'APPROVAL_SUBMITTING',approvalAt:new Date().toISOString()});},
  observe(code){if(record.status!=='APPROVAL_SUBMITTING'||!record.approvalAt)throw Error('PAYPAL_BUYER_APPROVAL_REQUIRED');if(!/^MX\d{6}-\d{8}(?:_\d+)?$/.test(code||''))throw Error('PAYPAL_ORDER_ID_REQUIRED');write({...record,status:'OBSERVED_ORDER',orderCode:code});},
  confirm(code){if(record.status!=='OBSERVED_ORDER'||record.orderCode!==code)throw Error('PAYPAL_CONFIRMATION_IDENTITY_REQUIRED');write({...record,status:'CONFIRMED',confirmedAt:new Date().toISOString()});}
 };
}
function requireSandboxPage(value){const u=new URL(value);if(u.protocol!=='https:'||!['sandbox.paypal.com','www.sandbox.paypal.com'].includes(u.hostname)||u.port||u.username||u.password)throw Error('PAYPAL_SANDBOX_REQUIRED_BEFORE_CREDENTIALS');return u;}
function loadBuyer({io=fs}={}){const p=path.resolve('playwright/.auth/mx-s2-paypal-buyer.json');let b;try{b=JSON.parse(io.readFileSync(p,'utf8'));}catch{throw Error('PAYPAL_APPROVED_LOCAL_BUYER_REQUIRED');}if(b.environment!=='S2'||b.provider!=='PAYPAL_SANDBOX'||typeof b.email!=='string'||!b.email.includes('@')||typeof b.password!=='string'||!b.password)throw Error('PAYPAL_APPROVED_LOCAL_BUYER_REQUIRED');return b;}
module.exports={attemptPath,assertAvailable,begin,isAttemptBlocked,attemptStatus,reconcileUnapproved,requireSandboxPage,loadBuyer};

// PayPal also sets parent-domain cookies on sandbox. Preserve them without
// importing Samsung cart/account identity into a fresh guest context.
function providerState(state) {
  return {
    cookies: state.cookies.filter(cookie => /(^|\.)paypal\.com$/.test(cookie.domain.replace(/^\./, ''))),
    origins: state.origins.filter(origin => {
      try { return ['https://sandbox.paypal.com', 'https://www.sandbox.paypal.com'].includes(new URL(origin.origin).origin); }
      catch { return false; }
    }),
  };
}
const buyerStateFile = path.resolve('playwright/.auth/mx-s2-paypal-buyer-state.json');
function loadBuyerState() {
  return fs.existsSync(buyerStateFile) ? providerState(JSON.parse(fs.readFileSync(buyerStateFile, 'utf8'))) : {cookies:[],origins:[]};
}
async function saveBuyerState(context) {
  fs.writeFileSync(buyerStateFile, JSON.stringify(providerState(await context.storageState())), {mode:0o600});
}
function singlePaymentPlan(text, cartTotal) {
  const amounts = [...text.matchAll(/\$([\d,]+\.\d{2})/g)].map(match => Number(match[1].replace(/,/g, '')));
  const [amount, total, savings = 0] = amounts;
  if (!/^\s*1x\b/.test(text) || ![2,3].includes(amounts.length) || !Number.isFinite(cartTotal) ||
      cartTotal <= 0 || amount <= 0 || amount !== total || amount > cartTotal ||
      Math.abs(amount + savings - cartTotal) > 0.01 || (amounts.length === 3 && !/Ahorre/.test(text))) {
    throw Error('PAYPAL_SINGLE_PAYMENT_QUOTE_UNPROVEN');
  }
  return {amount,savings,merchantTotal:cartTotal,currency:'MXN',installments:1};
}
function checkoutPhase(value,{emailVisible=false,planVisible=false}={}){
 const url=requireSandboxPage(value);
 if(url.pathname==='/pay/generic-error')return 'PROVIDER_ERROR';
 if(emailVisible)return 'LOGIN_REQUIRED';
 return planVisible?'READY':'WAIT';
}
Object.assign(module.exports, {providerState,loadBuyerState,saveBuyerState,singlePaymentPlan,checkoutPhase});
