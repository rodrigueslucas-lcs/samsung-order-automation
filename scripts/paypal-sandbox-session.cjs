// API debug logging can expose fill values even without a Test reporter.
// Suppress it in this credential-only process before loading Playwright.
process.env.DEBUG='';process.env.PWDEBUG='0';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const runtime=require('../utils/mxPaypalOrderAttempt.cjs');
const {launchAuthVerifier}=require('../utils/authBrowserTermination.cjs');
const {acquireMarketLease}=require('../utils/authMarketLease.cjs');

async function buyerDashboardReady(page,protectedDocument){
 let url;try{url=runtime.requireSandboxPage(page.url())}catch{return false}
 return url.pathname==='/myaccount/summary'&&protectedDocument&&await page.locator('a[href="/signout"], a[href^="/signout?"]').filter({visible:true}).count()>0;
}

// This process has no Playwright Test reporter or trace. Credentials never
// enter the parent worker's API-step titles, parameters or error attachments.
async function main(){
 const release=acquireMarketLease('mx','S2');let verifier,page,phase='INITIALIZE';
 try{
  const buyer=runtime.loadBuyer(),file=path.resolve('playwright/.auth/mx-s2-paypal-buyer-verified.json');
  const fingerprint=crypto.createHash('sha256').update(buyer.email).digest('hex');let prior;
  try{prior=JSON.parse(fs.readFileSync(file,'utf8'));}catch{}
  verifier=await launchAuthVerifier(chromium,{channel:'chrome',headless:false});
  const context=await verifier.browser.newContext({storageState:prior?.buyerFingerprint===fingerprint?runtime.loadBuyerState():{cookies:[],origins:[]},viewport:{width:1440,height:900}});
  page=await context.newPage();page.setDefaultTimeout(15000);
  let protectedDocument=false;
  page.on('response',response=>{const url=new URL(response.url());if(response.ok()&&url.origin==='https://www.sandbox.paypal.com'&&url.pathname==='/myaccount/summary')protectedDocument=true;});
  await page.route('**/*',route=>{
   const request=route.request();
   if(request.isNavigationRequest()&&request.frame()===page.mainFrame()){
    try{runtime.requireSandboxPage(request.url());}catch{return route.abort('blockedbyclient');}
   }
   return route.continue();
  });
  phase='OPEN_SIGNIN';
  // A valid provider session redirects immediately to its dashboard. Waiting
  // for the obsolete sign-in document's load/evaluation can time out even
  // though the protected response and native dashboard are already present.
  await page.goto('https://www.sandbox.paypal.com/signin',{waitUntil:'commit',timeout:30000}).catch(error=>{if(error.name!=='TimeoutError')throw error;});
  phase='NATIVE_SURFACE';
  await page.locator('#email, a[href="/signout"], a[href^="/signout?"]').filter({visible:true}).first().waitFor({state:'visible',timeout:30000});
  runtime.requireSandboxPage(page.url());
  // The current native Spanish dashboard has no heading role. Its accepted
  // protected document plus visible authenticated sign-out control is proof;
  // HTTP 200, a URL or a session file alone never suffices.
  const ready=()=>buyerDashboardReady(page,protectedDocument);
  if(!await ready()){
   const email=page.locator('#email'),password=page.locator('#password');
   phase='EMAIL';await email.waitFor({state:'visible'});runtime.requireSandboxPage(page.url());await email.fill(buyer.email);
   if(!await password.isVisible())await page.getByRole('button',{name:/^(Next|Avançar)$/}).click();
   phase='PASSWORD';await password.waitFor({state:'visible'});runtime.requireSandboxPage(page.url());await password.fill(buyer.password);
   phase='SUBMIT';
   await page.getByRole('button',{name:/^Log In$/i}).click();
   phase='VERIFY';const until=Date.now()+30000;while(!await ready()&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,500));
   if(!await ready()){
    const challenge=await page.locator('input[autocomplete="one-time-code"], iframe[title*="CAPTCHA"], #splitHybridCaptcha, #splitPasswordCaptcha').filter({visible:true}).count();
    if(!challenge)throw Error('PAYPAL_BUYER_SIGNIN_NOT_PROVEN');
    console.log('PAYPAL_BUYER_HUMAN_REQUIRED');
    const end=Date.now()+90000;while(!await ready()&&Date.now()<end)await new Promise(resolve=>setTimeout(resolve,500));
   }
  }
  if(!await ready())throw Error('PAYPAL_BUYER_AUTH_NOT_PROVEN');
  runtime.requireSandboxPage(page.url());
  await runtime.saveBuyerState(context);
  fs.writeFileSync(file,JSON.stringify({provider:'PAYPAL_SANDBOX',environment:'S2',buyerFingerprint:fingerprint,protectedDocumentAccepted:true,dashboardVisible:true,verifiedAt:new Date().toISOString()}),{mode:0o600});
  console.log('PAYPAL_BUYER_AUTH_READY');
 }catch{
  // Constant phase and booleans only. Never retain raw locator errors or DOM.
  const diagnostic={phase,emailVisible:!!await page?.locator('#email').isVisible().catch(()=>false),passwordVisible:!!await page?.locator('#password').isVisible().catch(()=>false),dashboardRoute:false};
  try{diagnostic.dashboardRoute=new URL(page.url()).pathname==='/myaccount/summary'}catch{}
  fs.mkdirSync('test-results/paypal-auth',{recursive:true});
  fs.writeFileSync('test-results/paypal-auth/last-verification.json',JSON.stringify(diagnostic));
  throw Error('PAYPAL_BUYER_AUTH_UNPROVEN');
 }finally{try{await verifier?.close()}finally{release()}}
}
if(require.main===module)main().catch(()=>{console.error('PAYPAL_BUYER_AUTH_UNPROVEN');process.exitCode=2;});
module.exports={main,buyerDashboardReady};
