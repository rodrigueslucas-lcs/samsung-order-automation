const test=require('node:test'),assert=require('node:assert/strict');
const {assertEppPasswordOutcome,isProvenEppRenderBlock}=require('../../scripts/auth-refresh-epp.cjs');
const {closeUnprovenPasswordAuthBrowser}=require('../../utils/authIdleBrowser.cjs');
const options={market:'mx',environment:'S2',rootUrl:'https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/',profileDir:'playwright/profiles/epp/s2-mx-qa',attemptState:'ENDED',passwordAttempted:true,reason:'AUTH_PASSWORD_OUTCOME_UNPROVEN',humanRequired:false};
function fixture({captcha=false,mfa=false,password=true,foreign=false}={}){
 let url='https://account.samsung.com/iam/sign-in/password',closed=0;
 const control={filter(){return this},first(){return this},isVisible:async()=>password};
 const account={url:()=>url,isClosed:()=>false,locator:selector=>selector.startsWith('input')?control:{filter(){return this},count:async()=>Number(captcha)},getByText:()=>({first(){return this},isVisible:async()=>mfa})};
 const pages=[account];if(foreign)pages.push({isClosed:()=>false,url:()=> 'https://example.test/private'});
 const browser={isConnected:()=>true,contexts:()=>[{pages:()=>pages}]};
 return{browser,account,change:()=>{url+='?different-authorization=synthetic';},get closed(){return closed},close:async(_browser,{canClose})=>{assert.equal(await canClose(),true);closed++}};
}
test('a previously attempted visible password is an ended unknown outcome, never another CAPTCHA request',()=>{
 assert.throws(()=>assertEppPasswordOutcome({passwordAttempted:true},true),e=>e.code==='AUTH_PASSWORD_OUTCOME_UNPROVEN'&&e.eppReason===e.code&&e.exitCode===1);
 assert.doesNotThrow(()=>assertEppPasswordOutcome({passwordAttempted:false},true));assert.doesNotThrow(()=>assertEppPasswordOutcome({passwordAttempted:true},false));
 assert.throws(()=>assertEppPasswordOutcome({passwordAttempted:true},true,{humanRequired:true}),e=>e.exitCode===79&&e.eppReason==='EPP_HUMAN_PENDING');
});
test('only exact native programme-render evidence blocks recovery; auth/network errors are not reclassified',()=>{
 assert.equal(isProvenEppRenderBlock({eppStage:'PROGRAM_PROOF',eppReason:'COMMERCE_CONTENT_NOT_RENDERED'}),true);
 for(const error of [{eppStage:'SAMSUNG_ACCOUNT',eppReason:'COMMERCE_CONTENT_NOT_RENDERED'},{eppStage:'PROGRAM_PROOF',eppReason:'NETWORK_ERROR'},{eppStage:'PROGRAM_PROOF',eppReason:'AUTH_PASSWORD_OUTCOME_UNPROVEN'},{}])assert.equal(isProvenEppRenderBlock(error),false);
});
test('the exact ended managed password page closes without reading or submitting credentials',async()=>{
 const f=fixture();assert.equal(await closeUnprovenPasswordAuthBrowser(f.browser,options,{close:f.close}),true);assert.equal(f.closed,1);
});
for(const state of [{captcha:true},{mfa:true},{password:false},{foreign:true}])test('a real human gate or unrelated page is preserved '+JSON.stringify(state),async()=>{
 const f=fixture(state);assert.equal(await closeUnprovenPasswordAuthBrowser(f.browser,options,{close:f.close}),false);assert.equal(f.closed,0);
});
test('only an ended, non-human and positively recorded password attempt can authorize closure',async()=>{
 for(const changed of [{attemptState:'HUMAN_PENDING'},{humanRequired:true},{passwordAttempted:false},{reason:'OTHER'}]){const f=fixture();assert.equal(await closeUnprovenPasswordAuthBrowser(f.browser,{...options,...changed},{close:f.close}),false);assert.equal(f.closed,0)}
});
test('a newer authorization between observations cannot be closed with the previous attempt',async()=>{
 const f=fixture();await assert.rejects(closeUnprovenPasswordAuthBrowser(f.browser,options,{close:async(_browser,{canClose})=>{f.change();assert.equal(await canClose(),false);throw Error('newer authorization preserved')}}),/newer authorization preserved/);assert.equal(f.closed,0);
});
test('real Chromium closes an ended blank-password attempt without a credential action',async()=>{
 const browser=await require('@playwright/test').chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage();await page.route('https://account.samsung.com/iam/sign-in/password',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><input type="password"><button>Iniciar sesión</button>'}));
  await page.goto('https://account.samsung.com/iam/sign-in/password');
  assert.equal(await page.locator('input').inputValue(),'');
  assert.equal(await closeUnprovenPasswordAuthBrowser(browser,{...options,profileDir:undefined}),true);
  assert.equal(browser.isConnected(),false);
  console.log('NATIVE_PASSWORD_ATTEMPT_CLEANUP '+JSON.stringify({providerFixture:true,closed:true,passwordSubmitted:false,humanGate:false}));
 }finally{await browser.close().catch(()=>{})}
});
