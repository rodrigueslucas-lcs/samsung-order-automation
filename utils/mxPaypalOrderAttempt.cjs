const fs=require('node:fs'),path=require('node:path');
const {requirePaymentSubmitOptIn}=require('./destructiveGuards');
function attemptPath(config){const u=new URL(config.baseUrl);if(config.environment!=='S2'||u.origin!=='https://stg2.shop.samsung.com'||u.pathname!=='/mx/')throw Error('MX_PAYPAL_S2_BASE_SCOPE_REQUIRED');return path.resolve('playwright/.auth/mx-s2-paypal-SAM-25004.json');}
function assertAvailable(config,{io=fs,env=process.env}={}){requirePaymentSubmitOptIn(env);const file=attemptPath(config);if(io.existsSync(file))throw Error('MX_PAYPAL_EXISTING_ATTEMPT_RECONCILE_BEFORE_ANOTHER_ORDER');}
function begin(page,config,{io=fs,env=process.env}={}){
 assertAvailable(config,{io,env});const u=new URL(page.url());if(u.origin!=='https://stg2.shop.samsung.com'||u.pathname!=='/mx/checkout/one'||u.searchParams.get('step')!=='CHECKOUT_STEP_PAYMENT')throw Error('MX_PAYPAL_NATIVE_PAYMENT_ROUTE_REQUIRED');
 const file=attemptPath(config);let record={id:'SAM-25004',market:'MX',environment:'S2',status:'SUBMITTING',at:new Date().toISOString()};io.mkdirSync(path.dirname(file),{recursive:true});io.writeFileSync(file,JSON.stringify(record),{flag:'wx'});
 const write=()=>io.writeFileSync(file,JSON.stringify(record,null,2));
 return{provider(url){requireSandboxPage(url);record={...record,status:'PROVIDER_PENDING',providerUrl:url};write();},approval(){if(record.status!=='PROVIDER_PENDING')throw Error('PAYPAL_APPROVAL_ALREADY_SUBMITTED_OR_UNPROVEN');record={...record,status:'APPROVAL_SUBMITTING',approvalAt:new Date().toISOString()};write();},observe(code){if(!record.approvalAt)throw Error('PAYPAL_BUYER_APPROVAL_REQUIRED');if(!/^MX\d{6}-\d{8}(?:_\d+)?$/.test(code||''))throw Error('PAYPAL_ORDER_ID_REQUIRED');record={...record,status:'OBSERVED_ORDER',orderCode:code};write();},confirm(code){if(record.status!=='OBSERVED_ORDER'||record.orderCode!==code)throw Error('PAYPAL_CONFIRMATION_IDENTITY_REQUIRED');record={...record,status:'CONFIRMED',confirmedAt:new Date().toISOString()};write();}};
}
function requireSandboxPage(value){const u=new URL(value);if(u.protocol!=='https:'||!['sandbox.paypal.com','www.sandbox.paypal.com'].includes(u.hostname)||u.port||u.username||u.password)throw Error('PAYPAL_SANDBOX_REQUIRED_BEFORE_CREDENTIALS');return u;}
function loadBuyer({io=fs}={}){const p=path.resolve('playwright/.auth/mx-s2-paypal-buyer.json');let b;try{b=JSON.parse(io.readFileSync(p,'utf8'));}catch{throw Error('PAYPAL_APPROVED_LOCAL_BUYER_REQUIRED');}if(b.environment!=='S2'||b.provider!=='PAYPAL_SANDBOX'||typeof b.email!=='string'||!b.email.includes('@')||typeof b.password!=='string'||!b.password)throw Error('PAYPAL_APPROVED_LOCAL_BUYER_REQUIRED');return b;}
module.exports={attemptPath,assertAvailable,begin,requireSandboxPage,loadBuyer};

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
