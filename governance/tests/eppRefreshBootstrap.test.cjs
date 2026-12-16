const {test}=require('node:test');const assert=require('node:assert/strict');
const {getEppConfig}=require('../../config/markets/epp');const {needsEppBootstrap,prepareEppCookie,reuseNativeEppSession}=require('../../scripts/auth-refresh-epp.cjs');
const config=getEppConfig('MX',{ENVIRONMENT:'S2'});
const page=(url,text)=>({url:()=>url,isClosed:()=>false,locator:()=>({innerText:async()=>text})});

test('an ended failed EPP connection reattaches only its dedicated profile and closes before disconnect',async()=>{
 const {closeUnattachedEndedEppBrowser}=require('../../scripts/auth-refresh-epp.cjs');
 const files=require('../../utils/eppSession.cjs').getEppSessionPaths(config),calls=[];
 const ended={stage:'CONNECT_BROWSER',humanRequired:false,handoff:{attemptState:'ENDED',endedStage:'CONNECT_BROWSER'}};
 assert.equal(await closeUnattachedEndedEppBrowser(config,files,ended,{capture:async(identity,options)=>{
  assert.deepEqual(identity,{market:'mx',environment:'S2',slot:'primary'});
  assert.equal(options.profilesRoot,require('path').dirname(files.profile));calls.push('reattach');
  return{closeEnded:async options=>{assert.deepEqual(options,{rootUrl:config.rootUrl.href,attemptState:'ENDED',humanRequired:false});calls.push('close');return true;},dispose:async()=>calls.push('disconnect')};
 }}),true);
 assert.deepEqual(calls,['reattach','close','disconnect']);
});

test('human and unrelated-stage EPP attempts never acquire a cleanup connection',async()=>{
 const {closeUnattachedEndedEppBrowser}=require('../../scripts/auth-refresh-epp.cjs');
 for(const state of [
  {stage:'CONNECT_BROWSER',humanRequired:true,handoff:{attemptState:'ENDED',endedStage:'CONNECT_BROWSER'}},
  {stage:'CONNECT_BROWSER',humanRequired:false,handoff:{attemptState:'HUMAN_PENDING',endedStage:'CONNECT_BROWSER'}},
  {stage:'ACCOUNT_LOGIN',humanRequired:false,handoff:{attemptState:'ENDED',endedStage:'ACCOUNT_LOGIN'}},
  {stage:'CONNECT_BROWSER',humanRequired:false,handoff:{attemptState:'ENDED',endedStage:'ACCOUNT_LOGIN'}},
 ])assert.equal(await closeUnattachedEndedEppBrowser(config,{},state,{capture:()=>{throw Error('MUST_NOT_ATTACH');}}),false);
});

test('reattached cleanup preserves a newer human/business page and disconnects even on close failure',async()=>{
 const {closeUnattachedEndedEppBrowser}=require('../../scripts/auth-refresh-epp.cjs');
 const files=require('../../utils/eppSession.cjs').getEppSessionPaths(config);
 const state={stage:'CONNECT_BROWSER',humanRequired:false,handoff:{attemptState:'ENDED',endedStage:'CONNECT_BROWSER'}};
 for(const fail of [false,true]){let disconnected=false;
  const run=()=>closeUnattachedEndedEppBrowser(config,files,state,{capture:async()=>({closeEnded:async()=>{if(fail)throw Error('CLOSE_UNPROVEN');return false;},dispose:async()=>{disconnected=true;}})});
  if(fail)await assert.rejects(run,/CLOSE_UNPROVEN/);else assert.equal(await run(),false);
  assert.equal(disconnected,true);
 }
});
test('an owned empty EPP document requires one staging bootstrap instead of resuming an empty page',async()=>{assert.equal(await needsEppBootstrap(page(config.rootUrl.href,''),config),true);});
test('rendered EPP and verification gates are preserved in place',async()=>{for(const text of ['Hola QA','Código de verificación rechazado','Iniciar sesión'])assert.equal(await needsEppBootstrap(page(config.rootUrl.href,text),config),false);});
test('unreadable body is uncertainty, not permission to repeat setup',async()=>{const p=page(config.rootUrl.href,'');p.locator=()=>({innerText:async()=>{throw Error('fixture unavailable');}});assert.equal(await needsEppBootstrap(p,config),false);assert.equal(await needsEppBootstrap(page('about:blank',''),config),true);});

test('a manually renewed native EPP snapshot is verified before export and closes only after success',async()=>{
 const calls=[],native={marker:'native'},verified={marker:'verified'};
 assert.equal(await reuseNativeEppSession(config,{credentials:()=>({email:'qa@example.test'}),capture:async(id,options)=>{assert.equal(id.market,'mx');assert.ok(options.profilesRoot.endsWith('epp'));return{readEppSnapshot:async root=>{assert.equal(root,config.rootUrl.href);calls.push('capture');return native;},closeVerified:async()=>calls.push('close'),dispose:async()=>calls.push('disconnect')};},verify:async(c,s)=>{assert.equal(s,native);calls.push('verify');return verified;},persist:(c,s)=>{assert.equal(s,verified);calls.push('export');}}),true);
 assert.deepEqual(calls,['capture','verify','export','close','disconnect']);
});

test('unverified native EPP state never overwrites the export or closes the human browser',async()=>{
 const calls=[];
 await assert.rejects(reuseNativeEppSession(config,{credentials:()=>({email:'qa@example.test'}),capture:async()=>({readEppSnapshot:async()=>({}),closeVerified:async()=>calls.push('close'),dispose:async()=>calls.push('disconnect')}),verify:async()=>{throw Object.assign(Error('unproven'),{eppReason:'SERVER_PROOF_PENDING'});},persist:()=>calls.push('export')}),e=>e.eppReason==='SERVER_PROOF_PENDING');
 assert.deepEqual(calls,['disconnect']);
});

test('an already rendered staging setup is reused instead of repeating its navigation',async()=>{
 let navigations=0;const ready={isVisible:async()=>true,waitFor:async()=>{}};
 await prepareEppCookie({url:()=> 'https://stg2.shop.samsung.com/getcookie.html',goto:async()=>{navigations++;},getByText:()=>({filter:()=>({first:()=>ready})})},config);
 assert.equal(navigations,0);
});

test('dedicated EPP startup checks the window after setup commits, before waiting for content', async () => {
  const calls = [];
  let url = 'about:blank';
  const ready = { isVisible: async () => true, waitFor: async () => calls.push('ready') };
  const page = {
    url: () => url,
    goto: async (target, options) => { url = target; calls.push(options.waitUntil); },
    getByText: () => ({ filter: () => ({ first: () => ready }) }),
  };
  const onSetupCommit = async target => {
    assert.equal(target, page);
    assert.equal(new URL(target.url()).pathname, '/getcookie.html');
    calls.push('window');
  };
  await prepareEppCookie(page, config, { onSetupCommit });
  await prepareEppCookie(page, config, { onSetupCommit });
  assert.deepEqual(calls, ['commit', 'window', 'ready', 'ready']);
});

test('late committed setup can complete without retrying navigation; an unproven timeout still fails',async()=>{
 for(const visible of [true,false]){let url='about:blank',calls=0;const page={url:()=>url,goto:async target=>{url=target;calls++;throw Object.assign(Error('late navigation'),{name:'TimeoutError'});},getByText:()=>({filter:()=>({first:()=>({isVisible:async()=>visible,waitFor:async()=>{}})})})};
 if(visible)await prepareEppCookie(page,config);else await assert.rejects(prepareEppCookie(page,config),{name:'TimeoutError'});
 assert.equal(calls,1);
 }
});

test('completed CO activation landing resumes cookie then canonical programme without replaying email',async()=>{
 const {recoverActivatedEppLanding}=require('../../scripts/auth-refresh-epp.cjs');
 const cfg=getEppConfig('CO',{ENVIRONMENT:'S2',CO_EPP_PROGRAM:'co_epp_agre'}),calls=[];let url=new URL('multistore-register-success',cfg.rootUrl).href;
 const element={isVisible:async()=>false,waitFor:async()=>{}};
 const p={url:()=>url,isClosed:()=>false,getByText:()=>({filter:()=>({first:()=>element})}),goto:async target=>{calls.push(target);url=target;}};
 assert.equal(await recoverActivatedEppLanding(p,cfg),true);
 assert.deepEqual(calls,['https://stg2.shop.samsung.com/getcookie.html',cfg.rootUrl.href]);
 for(const value of [cfg.rootUrl.href,new URL('registration',cfg.rootUrl).href,'https://www.samsung.com/co/'])assert.equal(await recoverActivatedEppLanding({...p,url:()=>value},cfg),false);
});
