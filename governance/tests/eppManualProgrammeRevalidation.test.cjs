const test=require('node:test'),assert=require('node:assert/strict');
const {getEppConfig}=require('../../config/markets/epp');
const {manualProgrammeRevalidation,manualVipGate,prepareVipEmail}=require('../../scripts/auth-refresh-epp.cjs');
test('VIP member field accepts the correct read-only identity without rewriting it', async () => {
  const expected = 'member@example.invalid';
  let value = expected.toUpperCase();
  const field = {isVisible:async()=>true, inputValue:async()=>value, isEditable:async()=>false};
  await prepareVipEmail(field, expected);
  value = 'different@example.invalid';
  await assert.rejects(prepareVipEmail(field, expected), {eppReason:'EPP_IDENTITY_REQUIRED'});
  value = '';
  await assert.rejects(prepareVipEmail(field, expected), {eppReason:'EPP_IDENTITY_REQUIRED'});
  await prepareVipEmail({...field, isEditable:async()=>true, fill:async text=>{value=text;}}, expected);
  assert.equal(value,expected);
});
test('VIP access code is private to the interactive PE staging registration gate', () => {
  const cfg = getEppConfig('PE', { ENVIRONMENT:'S2', EPP_PROGRAM:'pe_membership_vip' });
  const gate = {status:'CODE_REQUIRED', reason:'VERIFICATION_CODE_GATE'};
  const page = path => ({url:()=>new URL(path,cfg.rootUrl).href, isClosed:()=>false});
  for (const path of ['auth/multistore','registration/']) {
    const p = page(path);
    assert.equal(manualVipGate(cfg,p,gate,{}),true);
    for (const env of [{CI:'1'},{JENKINS_URL:'ci'},{EPP_AUTH_MAINTENANCE:'1'},{EPP_AUTH_RESUME_ONLY:'1'}])
      assert.equal(manualVipGate(cfg,p,gate,env),false);
    for (const change of [{market:'CL'}, {environment:'S1'}, {authSlot:'second'}, {program:'pe_yape'}])
      assert.equal(manualVipGate({...cfg,...change},p,gate,{}),false);
    assert.equal(manualVipGate(cfg,p,{...gate,reason:'VERIFICATION_CODE_REJECTED'},{}),false);
  }
  for (const path of ['cart','/pe/registration','https://account.samsung.com/auth/multistore','https://www.samsung.com/pe/registration'])
    assert.equal(manualVipGate(cfg,page(path),gate,{}),false);
});
test('only explicit manual CO S2 FIRST co_epp_agre revalidation is allowed',()=>{
 const actual=getEppConfig('CO',{ENVIRONMENT:'S2',EPP_PROGRAM:'co_epp_agre'}),cfg={...actual,programPolicy:{...actual.programPolicy,allowAutomaticRetry:false,knownStatus:'BLOCKED_CALLBACK_TO_PRODUCTION'}},args=['--revalidate-observed-program'];
 assert.equal(manualProgrammeRevalidation(cfg,args,{}),true);
 assert.equal(cfg.programPolicy.allowAutomaticRetry,false);
 assert.equal(manualProgrammeRevalidation(cfg,[],{}),false);
 for(const change of [{market:'PE'},{environment:'S1'},{authSlot:'second'},{program:'alianzas_co'},{rootUrl:new URL('https://www.samsung.com/co/multistore/co_epp_agre/co_epp_agre/')}])assert.equal(manualProgrammeRevalidation({...cfg,...change},args,{}),false);
 assert.equal(manualProgrammeRevalidation(cfg,args,{EPP_AUTH_MAINTENANCE:'1'}),false);
});
test('CO legacy uses same-profile staging identity entry without changing entitlement policy',()=>{const cfg=getEppConfig('CO',{ENVIRONMENT:'S2',EPP_PROGRAM:'co_epp_agre'});assert.equal(cfg.identityEntryUrl.href,'https://stg2.shop.samsung.com/co/');assert.equal(cfg.rootUrl.pathname,'/co/multistore/co_epp_agre/co_epp_agre/');assert.equal(cfg.programPolicy.allowAutomaticRetry,true);assert.equal(getEppConfig('CO',{ENVIRONMENT:'S1'}).identityEntryUrl,null);});
