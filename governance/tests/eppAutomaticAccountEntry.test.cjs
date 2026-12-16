const test=require('node:test'),assert=require('node:assert/strict');
const {navigateFreshEppProgrammeEntry,freshEppAccountPage,completeEppAccountLogin,assertEppPasswordOutcome}=require('../../scripts/auth-refresh-epp.cjs');
const cfg={market:'MX',environment:'S2',rootUrl:new URL('https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/')};
function fixture({error,account=true}={}){
 const fresh={url:()=> 'https://account.samsung.com/iam/sign-in/password',isClosed:()=>false};let navigated=false;
 const context={pages:()=>navigated&&account?[page,fresh]:[page]};
 const page={url:()=>cfg.rootUrl.href,isClosed:()=>false,context:()=>context,goto:async(url,options)=>{assert.equal(url,cfg.rootUrl.href);assert.equal(options.timeout,60000);assert.equal(options.waitUntil,'commit');navigated=true;if(error)throw error}};
 return{page,fresh,context};
}
test('a positively new Account page after controlled programme entry replaces only its own stale audit',async()=>{
 const f=fixture();let marks=0;assert.equal(await navigateFreshEppProgrammeEntry(f.page,cfg,{retainedAccount:false,onFreshAccount:()=>marks++}),f.fresh);assert.equal(marks,1);
});
test('a navigation timeout may hand off only to a positively observed fresh official Account page',async()=>{
 const error=Object.assign(new Error('synthetic timeout'),{name:'TimeoutError'}),f=fixture({error});let marks=0;
 assert.equal(await navigateFreshEppProgrammeEntry(f.page,cfg,{retainedAccount:false,onFreshAccount:()=>marks++}),f.fresh);assert.equal(marks,1);
 for(const state of [{account:false},{account:true}]){const p=fixture({error,...state});await assert.rejects(navigateFreshEppProgrammeEntry(p.page,cfg,{retainedAccount:state.account,onFreshAccount:()=>assert.fail('no fresh proof')}),/synthetic timeout/)}
});
test('generic network failures and retained Account state never authorize a fresh password audit',async()=>{
 const error=new Error('synthetic network failure'),f=fixture({error});await assert.rejects(navigateFreshEppProgrammeEntry(f.page,cfg,{retainedAccount:false,onFreshAccount:()=>assert.fail('no timeout handoff')}),/synthetic network failure/);
 const held=fixture();assert.equal(await navigateFreshEppProgrammeEntry(held.page,cfg,{onFreshAccount:()=>assert.fail('retained state must not reset')}),held.page);
});
test('foreign and duplicate Account pages cannot become automatic identity proof',async()=>{
 const page=url=>({url:()=>url,isClosed:()=>false});assert.equal(freshEppAccountPage({pages:()=>[page('https://example.test/iam/sign-in/password')]}),null);
 assert.throws(()=>freshEppAccountPage({pages:()=>[page('https://account.samsung.com/iam/oauth2/authorize'),page('https://account.samsung.com/iam/sign-in/password')]}),error=>error.eppReason==='MULTIPLE_ACCOUNT_HANDOFFS');
});
test('Production and mismatched market entries fail before navigation',async()=>{
 for(const rootUrl of [new URL('https://www.samsung.com/mx/'),new URL('https://stg2.shop.samsung.com/co/multistore/fixture/fixture/')])await assert.rejects(navigateFreshEppProgrammeEntry({goto:()=>assert.fail('no unsafe navigation')},{...cfg,rootUrl}),/Invalid staging EPP entry/);
});
test('real Chromium fresh Account handoff submits one synthetic password without manual intervention',async()=>{
 const browser=await require('@playwright/test').chromium.launch({channel:'chrome',headless:true,args:['--proxy-server=http://127.0.0.1:9']});
 try{
  const context=await browser.newContext(),page=await context.newPage();let submitted=0,correct=false,fresh=false;const handoff={passwordAttempted:true,emailPhase:'CHALLENGE'};
  await page.exposeFunction('fixtureSubmitted',value=>{submitted++;correct=value});
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.href===cfg.rootUrl.href&&submitted)return route.fulfill({contentType:'text/html; charset=utf-8',body:'<main>Fixture returned</main>'});if(u.origin==='https://account.samsung.com'&&u.pathname==='/iam/sign-in/password')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><input type="password"><button onclick="window.fixtureSubmitted(document.querySelector('input').value==='synthetic-only').then(()=>location.href='${cfg.rootUrl.href}')">Iniciar sesión</button>`});return route.abort()});
  // Simulate the completed server redirect at the navigation boundary; every
  // document and the subsequent credential action use the real local browser.
  // No provider HTTP request is allowed to escape the fixture.
  const navigation={context:()=>context,goto:async(url,options)=>{assert.equal(url,cfg.rootUrl.href);return page.goto('https://account.samsung.com/iam/sign-in/password',options)}};
  const account=await navigateFreshEppProgrammeEntry(navigation,cfg,{retainedAccount:false,onFreshAccount:()=>{handoff.passwordAttempted=false;handoff.emailPhase='NONE';fresh=true}});
  assert.equal(fresh,true);assert.doesNotThrow(()=>assertEppPasswordOutcome(handoff,true));
  await completeEppAccountLogin(account,{market:'mx',hostname:cfg.rootUrl.hostname,credentials:{email:'synthetic@example.invalid',password:'synthetic-only'},timeout:15000,handoff,startedNewAccountFlow:fresh,restrictedToExistingFlow:!fresh,log(){}});
  assert.equal(submitted,1);assert.equal(correct,true);assert.equal(page.url(),cfg.rootUrl.href);
  console.log('EPP_AUTOMATIC_ACCOUNT_FIXTURE '+JSON.stringify({providerFixture:true,navigationFixture:true,passwordSubmittedOnce:true,staleAuditReplaced:true,manualIntervention:false}));
 }finally{await browser.close().catch(()=>{})}
});
