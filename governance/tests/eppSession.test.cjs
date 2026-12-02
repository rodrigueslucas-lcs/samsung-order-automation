const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { getEppConfig } = require("../../config/markets/epp");
const { getEppSessionPaths, getPrimaryEppCredentials, loadEppSession, installEppSessionStorage, eppLoginResumeOptions } = require("../../utils/eppSession.cjs");
const { isEppPage, assertEppAuthContinuation } = require("../../scripts/auth-refresh-epp.cjs");
const {captureEppPageState}=require('../../utils/eppSession.cjs');

test('existing EPP attempt with audited NONE can perform its first ID step; flow resume never overrides credential audit',async()=>{
  const {completeEppAccountLogin}=require('../../scripts/auth-refresh-epp.cjs');
  for(const [phase,resume] of [['NONE',false],['READY',true],['CHALLENGE',true]]){
    let received;
    await completeEppAccountLogin({}, {handoff:{emailPhase:phase,passwordAttempted:false},restrictedToExistingFlow:true,
      resumeOnly:true,market:'pe',hostname:'stg2.shop.samsung.com'}, {complete:async(page,options)=>{received=options;}});
    assert.equal(received.resumeOnly,resume);assert.equal(received.resumeEmailPhase,phase);
    assert.equal(received.passwordAlreadySubmitted,false);
    assert.equal(received.restrictedToExistingFlow,undefined);
  }
});

test('EPP resumed attempt preserves password submission audit and rejects unknown outcome before action',async()=>{
  const {completeEppAccountLogin}=require('../../scripts/auth-refresh-epp.cjs');let received;
  await completeEppAccountLogin({}, {handoff:{emailPhase:'CHALLENGE',passwordAttempted:true},restrictedToExistingFlow:true,passwordAlreadySubmitted:false}, {complete:async(p,options)=>{received=options;}});
  assert.equal(received.passwordAlreadySubmitted,true);assert.equal(received.resumeOnly,true);
  await assert.rejects(completeEppAccountLogin({}, {handoff:{emailPhase:'NONE'},restrictedToExistingFlow:true}, {complete:async()=>assert.fail('unknown audit must not submit credentials')}),e=>e.eppReason==='HANDOFF_STATE_UNKNOWN');
});

test('EPP capture reads the current staging programme in place without visiting stored origins',async()=>{
  const config=getEppConfig('MX',{});
  const snapshot=await captureEppPageState({cookies:async()=>[],storageState:()=>{throw Error('must not navigate');}},{url:()=>config.rootUrl.href,evaluate:async()=>({localStorage:[{name:'synthetic',value:'fixture'}],sessionStorage:{synthetic:'fixture'}})},config);
  assert.equal(snapshot.storageState.origins.length,1);
  assert.equal(snapshot.storageState.origins[0].origin,config.rootUrl.origin);
  assert.equal(snapshot.sessionStorage.synthetic,'fixture');
});
test('EPP capture rejects a foreign programme before reading storage',async()=>{
  const config=getEppConfig('MX',{});
  await assert.rejects(captureEppPageState({}, {url:()=>config.rootUrl.origin+'/mx/'},config),/exact staging programme/);
});
test('EPP capture times out without accepting suspended storage as a valid snapshot',async()=>{
  const config=getEppConfig('MX',{});
  await assert.rejects(captureEppPageState({cookies:()=>new Promise(()=>{})},{url:()=>config.rootUrl.href,evaluate:async()=>({})},config,{timeoutMs:10}),error=>error.code==='EPP_SNAPSHOT_TIMEOUT');
});

test('EPP security denial and blocked redirects stop continuation without exposing the provider URL',()=>{
  assert.throws(()=>assertEppAuthContinuation({url:()=> 'https://account.samsung.com/iam/blocked?secret=fixture'}),e=>e.exitCode===78&&e.eppReason==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED'&&!e.message.includes('fixture'));
  assert.throws(()=>assertEppAuthContinuation({url:()=> 'about:blank'},{lastBlocked:()=>({reason:'PRODUCTION_NAVIGATION_BLOCKED'})}),e=>e.eppReason==='PRODUCTION_NAVIGATION_BLOCKED');
  assert.doesNotThrow(()=>assertEppAuthContinuation({url:()=> 'https://account.samsung.com/iam/login'}));
});
test('fresh EPP login never inherits an old email checkpoint', () => {
  assert.deepEqual(eppLoginResumeOptions({ emailPhase:'CHALLENGE', passwordAttempted:true },true), { resumeOnly:false, resumeEmailPhase:'NONE' });
  assert.deepEqual(eppLoginResumeOptions({ emailPhase:'NONE' }), { resumeOnly:false, resumeEmailPhase:'NONE' });
  assert.deepEqual(eppLoginResumeOptions({ emailPhase:'CHALLENGE' }), { resumeOnly:true, resumeEmailPhase:'CHALLENGE' });
  assert.throws(() => eppLoginResumeOptions({ emailPhase:'UNKNOWN' }), /Unknown/);
});

for (const market of ["MX", "PE", "CO", "CL"]) for (const environment of ["S1", "S2"]) {
  test(`${market} ${environment} isolates EPP files and profiles from Base Store`, () => {
    const config = getEppConfig(market, { ENVIRONMENT: environment });
    const files = getEppSessionPaths(config);
    assert.match(files.directory.replace(/\\/g, "/"), new RegExp(`/playwright/\\.auth/epp/${environment.toLowerCase()}/${market.toLowerCase()}${config.programNamespace?'/programs/'+config.program:''}$`));
    assert.match(files.profile.replace(/\\/g, "/"), /\/playwright\/profiles\/epp\//);
    assert.notEqual(files.profile, path.resolve(`playwright/profiles/${environment.toLowerCase()}-${market.toLowerCase()}-qa`));
  });
}

test("EPP FIRST credential lookup never inherits SECOND aliases or state", () => {
  const read = [];
  const io = { existsSync: () => true, readFileSync: file => { read.push(file); return JSON.stringify({ email: "synthetic@example.invalid", password: "fixture-only" }); } };
  const config = getEppConfig("CO", {});
  const value = getPrimaryEppCredentials(config, { MX_AUTH_SLOT: "second", CO_AUTH_SLOT: "second", CO_SECOND_SAMSUNG_EMAIL: "second@example.invalid" }, io);
  assert.equal(value.email, "synthetic@example.invalid");
  assert.ok(read.every(file => !file.includes("second") && path.basename(file) === "samsung-storefront-user.json"));
});

test("missing EPP state creates an empty context instead of a Base Store fallback", () => {
  assert.deepEqual(loadEppSession(getEppConfig("PE", {}), { existsSync: () => false }), { storageState: { cookies: [], origins: [] }, sessionStorage: {} });
});
test("CL uses the configured shared FIRST even without a CL-specific credential file", () => {
  const io = { existsSync: file => path.basename(file) === "mx-storefront-user.json", readFileSync: () => JSON.stringify({ email: "first@example.invalid", password: "fixture-only" }) };
  assert.equal(getPrimaryEppCredentials(getEppConfig("CL", {}), {}, io).email, "first@example.invalid");
});

for (const mismatch of [{ store: "BASE_STORE" }, { market: "MX" }, { environment: "S1" }, { root: "https://stg2.shop.samsung.com/pe/" }, { verified: false }]) {
  test(`EPP state rejects mismatched ${Object.keys(mismatch)[0]}`, () => {
    const config = getEppConfig("PE", {});
    const marker = { store: "EPP", market: "PE", environment: "S2", root: config.rootUrl.href, verified: true, ...mismatch };
    assert.throws(() => loadEppSession(config, { existsSync: () => true, readFileSync: () => JSON.stringify(marker) }), /another multistore/);
  });
}

test("EPP sessionStorage initialization is scoped to the precise origin and store root", async () => {
  let argumentsSeen;
  const context = { addInitScript: async (_, args) => { argumentsSeen = args; } };
  const config = getEppConfig("CL", {});
  await installEppSessionStorage(context, config, { synthetic: "fixture-only" });
  assert.equal(argumentsSeen.origin, config.rootUrl.origin);
  assert.equal(argumentsSeen.prefix, config.rootUrl.pathname);
  assert.notEqual(argumentsSeen.prefix, "/cl/");
});
test("resuming an owned EPP confirmation never requires navigating through Base Store", () => {
  const config = getEppConfig("MX", { ENVIRONMENT: "S1" });
  const page = (url, closed = false) => ({ url: () => url, isClosed: () => closed });
  assert.equal(isEppPage(page(config.rootUrl.href + "registration"), config), true);
  assert.equal(isEppPage(page(config.rootUrl.href), config), true);
  assert.equal(isEppPage(page("https://stg.shop.samsung.com/mx/"), config), false);
  assert.equal(isEppPage(page("https://account.samsung.com/"), config), false);
  assert.equal(isEppPage(page(config.rootUrl.href, true), config), false);
});
test('terminal EPP authorization is distinct from security blocking and live challenge',()=>{assert.throws(()=>assertEppAuthContinuation({url:()=> 'https://account.samsung.com/iam/error/authorize'}),e=>e.code==='AUTH_PROVIDER_ERROR'&&e.exitCode===1);});

 test('only an approved configured code gate can continue after programme proof denial', () => {
  const {canContinueApprovedProgrammeGate: allowed}=require('../../scripts/auth-refresh-epp.cjs');
  const config={accessMode:'verification-code',verificationCode:'synthetic-only'};
  assert.equal(allowed(config,{eppReason:'CORPORATE_ACTIVATION_REQUIRED'}),true);
  assert.equal(allowed(config,{eppReason:'ACCESS_GATE_VISIBLE'}),true);
  assert.equal(allowed({...config,verificationCode:''},{eppReason:'CORPORATE_ACTIVATION_REQUIRED'}),false);
  assert.equal(allowed({...config,accessMode:'existing-entitlement'},{eppReason:'CORPORATE_ACTIVATION_REQUIRED'}),false);
  for(const eppReason of ['VERIFICATION_CODE_REJECTED','SAMSUNG_ACCOUNT_SECURITY_BLOCKED','PRODUCTION_NAVIGATION_BLOCKED','EPP_VERIFIER_CLEANUP_TIMEOUT'])assert.equal(allowed(config,{eppReason}),false);
 });

test('configured identity fallback uses only the official staging entry before any Account/credential attempt',async()=>{const {prepareConfiguredEppIdentity}=require('../../scripts/auth-refresh-epp.cjs');const config={market:'PE',rootUrl:new URL('https://stg2.shop.samsung.com/pe/multistore/vip/vip/'),identityEntryUrl:new URL('https://stg2.shop.samsung.com/pe/')};const calls=[];const identity={state:'signed-out',login:{synthetic:true}};const d={prepare:async()=>calls.push('prepare official identity'),control:()=>({waitFor:async()=>calls.push('wait profile')}),profile:async()=>{calls.push('read actual profile');return identity;}};for(const guard of [{resumeOnly:true},{accountNavigationObserved:true},{passwordAttempted:true}]){assert.equal(await prepareConfiguredEppIdentity({},config,guard,d),null);assert.equal(calls.length,0);}assert.equal(await prepareConfiguredEppIdentity({},config,{},d),identity);assert.deepEqual(calls,['prepare official identity','wait profile','read actual profile']);for(const url of ['https://www.samsung.com/pe/','https://stg2.shop.samsung.com/co/','https://stg2.shop.samsung.com/pe/checkout/one'])await assert.rejects(prepareConfiguredEppIdentity({},{...config,identityEntryUrl:new URL(url)},{},d),/configured staging/);});

test('standalone EPP refresh closes a recorded security refusal while preserving live human/unknown pages',async()=>{const {closeRecordedEppProviderDenial:close}=require('../../scripts/auth-refresh-epp.cjs');const denied={url:()=> 'https://account.samsung.com/iam/blocked'},browser={contexts:()=>[{pages:()=>[denied]}]};let count=0;const d={close:async(page,options)=>{assert.equal(page,denied);assert.equal(options.includeSecurityBlocked,true);count++;return true;}};const opts={reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',recordedReason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED'};assert.equal(await close(browser,opts,d),true);for(const override of [{recordedReason:undefined},{humanRequired:true},{reason:'UNKNOWN'}])assert.equal(await close(browser,{...opts,...override},d),false);assert.equal(await close({contexts:()=>[{pages:()=>[{url:()=> 'https://account.samsung.com/iam/oauth2/authorize'}]}]},opts,d),false);assert.equal(count,1);});
