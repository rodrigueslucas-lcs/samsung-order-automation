const {test}=require('node:test');
const assert=require('node:assert/strict');
const {closeIdleAuthBrowser,closeBlockedEppAuthBrowser}=require('../../utils/authIdleBrowser.cjs');
function fixture(urls,{gate=false}={}){
 let closes=0;
 const browser={isConnected:()=>true,contexts:()=>[{pages:()=>urls.map(url=>({isClosed:()=>false,url:()=>url,locator:()=>({filter:()=>({count:async()=>gate?1:0})})}))}],newBrowserCDPSession:async()=>({send:async command=>{assert.equal(command,'Browser.close');closes++;}})};
 return{browser,closes:()=>closes};
}
const options={market:'mx',environment:'S2',rootUrl:'https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/'};
for(const market of ['mx','pe','co','cl'])test('recorded ended EPP denial closes exact '+market+' programme, not an active handoff',async()=>{
 const rootUrl=`https://stg2.shop.samsung.com/${market}/multistore/fixture_program/fixture_program/`;
 const scoped={market,environment:'S2',rootUrl,reason:'CORPORATE_ACTIVATION_REQUIRED',recordedReason:'CORPORATE_ACTIVATION_REQUIRED'};
 const closed=fixture([rootUrl+'registration','about:blank'],{gate:true});
 assert.equal(await closeBlockedEppAuthBrowser(closed.browser,scoped),true);assert.equal(closed.closes(),1);
 for(const humanRequired of [true]){const human=fixture([rootUrl+'registration'],{gate:true});assert.equal(await closeBlockedEppAuthBrowser(human.browser,{...scoped,humanRequired}),false);assert.equal(human.closes(),0);}
 for(const extra of ['https://account.samsung.com/iam/oauth2/authorize',rootUrl+'checkout/one',rootUrl.replaceAll('fixture_program','another_program'),'https://www.samsung.com/'+market+'/']){
  const unrelated=fixture([rootUrl+'registration',extra]);assert.equal(await closeBlockedEppAuthBrowser(unrelated.browser,scoped),false);assert.equal(unrelated.closes(),0);
 }
 for(const change of [{recordedReason:null},{recordedReason:'VERIFICATION_CODE_REJECTED'},{reason:'NETWORK_ERROR',recordedReason:'NETWORK_ERROR'}]){
  const missing=fixture([rootUrl+'registration']);assert.equal(await closeBlockedEppAuthBrowser(missing.browser,{...scoped,...change}),false);assert.equal(missing.closes(),0);
 }
});

test('blocked EPP cleanup rejects an unscoped root and never closes a blank-only browser',async()=>{
 const f=fixture(['about:blank']);const scoped={...options,reason:'CORPORATE_ACTIVATION_REQUIRED',recordedReason:'CORPORATE_ACTIVATION_REQUIRED'};
 assert.equal(await closeBlockedEppAuthBrowser(f.browser,scoped),false);
 await assert.rejects(closeBlockedEppAuthBrowser(f.browser,{...scoped,rootUrl:'https://www.samsung.com/mx/'}),/exact staging programme/);
 assert.equal(f.closes(),0);
});

test('a newer Account challenge during CDP attachment prevents terminal programme closure',async()=>{
 let url=options.rootUrl+'registration',closed=false,detached=false;
 const page={isClosed:()=>false,url:()=>url};
 const browser={isConnected:()=>true,contexts:()=>[{pages:()=>[page]}],newBrowserCDPSession:async()=>{url='https://account.samsung.com/iam/oauth2/authorize';return{send:async()=>{closed=true;},detach:async()=>{detached=true;}};}};
 assert.equal(await closeBlockedEppAuthBrowser(browser,{...options,reason:'CORPORATE_ACTIVATION_REQUIRED',recordedReason:'CORPORATE_ACTIVATION_REQUIRED'}),false);
 assert.equal(closed,false);assert.equal(detached,true);
});

test('real Chromium closes a recorded blocked programme with an email form without external requests',async()=>{
 const {chromium}=require('@playwright/test');const browser=await chromium.launch({headless:true});
 try{const context=await browser.newContext(),page=await context.newPage();await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<input type="email"><h1>Registration</h1>'}));await page.goto(options.rootUrl+'registration');
  assert.equal(await closeBlockedEppAuthBrowser(browser,{...options,reason:'CORPORATE_ACTIVATION_REQUIRED',recordedReason:'CORPORATE_ACTIVATION_REQUIRED'}),true);
  if(browser.isConnected())await new Promise(resolve=>browser.once('disconnected',resolve));assert.equal(browser.isConnected(),false);
 }finally{await browser.close();}
});
for(const urls of [['about:blank'],['chrome-error://chromewebdata/','about:blank'],[options.rootUrl,'https://stg2.shop.samsung.com/getcookie.html','about:blank'],[options.rootUrl,'devtools://devtools/bundled/devtools_app.html']])test('ended owned auth closes its idle pages: '+urls.map(u=>new URL(u).pathname).join(','),async()=>{const f=fixture(urls);assert.equal(await closeIdleAuthBrowser(f.browser,options),true);assert.equal(f.closes(),1);});
for(const url of ['https://account.samsung.com/iam/oauth2/authorize','https://account.samsung.com/iam/blocked','https://www.samsung.com/mx/','https://stg2.shop.samsung.com/co/','https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/checkout/one','https://example.invalid/'])test('idle cleanup preserves unknown, human or business page '+url,async()=>{const f=fixture(['about:blank',url]);assert.equal(await closeIdleAuthBrowser(f.browser,options),false);assert.equal(f.closes(),0);});
test('an explicit human handoff survives even on a blank/loading view',async()=>{const f=fixture(['about:blank']);assert.equal(await closeIdleAuthBrowser(f.browser,{...options,humanRequired:true}),false);assert.equal(f.closes(),0);});
test('a corporate activation form on the owned homepage survives',async()=>{const f=fixture([options.rootUrl],{gate:true});assert.equal(await closeIdleAuthBrowser(f.browser,options),false);assert.equal(f.closes(),0);});
test('cleanup validates exact staging market before any close',async()=>{const f=fixture(['about:blank']);await assert.rejects(closeIdleAuthBrowser(f.browser,{...options,rootUrl:'https://www.samsung.com/mx/'}),/staging market/);assert.equal(f.closes(),0);});

test('ended EPP identity bootstrap may close only its explicitly configured staging market home',async()=>{
 const cl={market:'cl',environment:'S2',rootUrl:'https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/',identityEntryUrl:'https://stg2.shop.samsung.com/cl/'};
 for(const gate of [false,true]){const f=fixture([cl.identityEntryUrl,'devtools://devtools/bundled/devtools_app.html'],{gate});assert.equal(await closeIdleAuthBrowser(f.browser,cl),!gate);assert.equal(f.closes(),gate?0:1);}
 const human=fixture([cl.identityEntryUrl]);assert.equal(await closeIdleAuthBrowser(human.browser,{...cl,humanRequired:true}),false);
 for(const identityEntryUrl of ['https://www.samsung.com/cl/','https://stg2.shop.samsung.com/co/','https://stg2.shop.samsung.com/cl/checkout/one']){const f=fixture([identityEntryUrl]);await assert.rejects(closeIdleAuthBrowser(f.browser,{...cl,identityEntryUrl}),/identity entry/);assert.equal(f.closes(),0);}
 const unrelated=fixture(['https://stg2.shop.samsung.com/cl/checkout/one']);assert.equal(await closeIdleAuthBrowser(unrelated.browser,cl),false);
});
test('real Chromium blank and ended staging landing close without retaining the process',async()=>{
 const {chromium}=require('@playwright/test');const browser=await chromium.launch({headless:true});try{const context=await browser.newContext(),page=await context.newPage();await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<h1>Page Under Maintenance</h1>'}));await page.goto(options.rootUrl);await context.newPage();assert.equal(await closeIdleAuthBrowser(browser,options),true);await new Promise(resolve=>{if(!browser.isConnected())resolve();else browser.once('disconnected',resolve);});assert.equal(browser.isConnected(),false);}finally{await browser.close();}
});
const {refreshAuth}=require('../../utils/authRefreshRunner.cjs');
for(const status of [1,79])test('Base refresh failure cleanup preserves human state, status '+status,async()=>{
 const calls=[];await assert.rejects(refreshAuth({market:'cl',environment:'S2',env:{}},{acquireMarket:()=>()=>calls.push('market released'),acquire:()=>()=>calls.push('lock released'),securityGate:async()=>null,runChild:async()=>status,log:()=>{},captureBrowser:async()=>({closeIdle:async()=>{calls.push('closed idle');return true;},dispose:async()=>calls.push('disconnected')})}));
 assert.equal(calls.includes('closed idle'),status!==79);assert.equal(calls.at(-1),'market released');
});

for(const market of ['mx','pe','co','cl'])for(const reason of ['VERIFICATION_CODE_GATE','ACCESS_GATE_VISIBLE'])test('ended code gate closes only recorded owned programme '+market+' '+reason,async()=>{
 const rootUrl=`https://stg2.shop.samsung.com/${market}/multistore/fixture_program/fixture_program/`;
 const opts={market,environment:'S2',rootUrl,reason,recordedReason:reason};
 for(const suffix of ['registration','multistore-register-success']){const f=fixture([rootUrl+suffix]);assert.equal(await closeBlockedEppAuthBrowser(f.browser,opts),true);}
 const human=fixture([rootUrl+'registration']);assert.equal(await closeBlockedEppAuthBrowser(human.browser,{...opts,humanRequired:true}),false);
 const unrecorded=fixture([rootUrl+'registration']);assert.equal(await closeBlockedEppAuthBrowser(unrecorded.browser,{...opts,recordedReason:undefined}),false);
 const account=fixture([rootUrl+'registration','https://account.samsung.com/iam/blocked']);assert.equal(await closeBlockedEppAuthBrowser(account.browser,opts),false);
});

for(const market of ['mx','pe','co','cl'])test('ended lifecycle owns cleanup independently of provider reason '+market,async()=>{const {closeEndedAuthBrowser}=require('../../utils/authIdleBrowser.cjs');const rootUrl=`https://stg2.shop.samsung.com/${market}/multistore/fixture/fixture/`;const opts={market,environment:'S2',rootUrl,attemptState:'ENDED'};for(const suffix of ['registration','auth/multistore','multistore-register-success']){const f=fixture([rootUrl+suffix],{gate:true});assert.equal(await closeEndedAuthBrowser(f.browser,opts),true);}for(const attemptState of ['HUMAN_PENDING',undefined]){const f=fixture([rootUrl+'registration']);assert.equal(await closeEndedAuthBrowser(f.browser,{...opts,attemptState}),false);}for(const foreign of ['https://account.samsung.com/iam/oauth2/authorize',rootUrl+'checkout/one','https://example.invalid/',rootUrl.replace('/fixture/fixture/','/other/other/')]){const f=fixture([rootUrl+'registration',foreign]);assert.equal(await closeEndedAuthBrowser(f.browser,opts),false);assert.equal(f.closes(),0);}});
for(const market of ['mx','pe','co','cl'])test('ended owned authorize callback closes only its staging market '+market,async()=>{
 const {closeEndedAuthBrowser}=require('../../utils/authIdleBrowser.cjs'),rootUrl=`https://stg2.shop.samsung.com/${market}/multistore/fixture/fixture/`,callback=`https://stg2.shop.samsung.com/${market}/login/authorize?code=synthetic&state=synthetic`,opts={market,environment:'S2',rootUrl,attemptState:'ENDED'};
 const f=fixture([callback]);assert.equal(await closeEndedAuthBrowser(f.browser,opts),true);assert.equal(f.closes(),1);
 for(const change of [{attemptState:'HUMAN_PENDING'},{humanRequired:true}]){const p=fixture([callback]);assert.equal(await closeEndedAuthBrowser(p.browser,{...opts,...change}),false);assert.equal(p.closes(),0)}
 for(const extra of ['https://account.samsung.com/iam/sign-in/credentials/qr-code','https://www.samsung.com/'+market+'/login/authorize',rootUrl+'checkout/one']){const p=fixture([callback,extra]);assert.equal(await closeEndedAuthBrowser(p.browser,opts),false);assert.equal(p.closes(),0)}
});
