const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {getEppConfig,S2_OPERATIONAL_PROGRAMMES} = require('../config/markets/epp');
const sessions = require('./eppSession.cjs');
const {verifyEppSnapshot} = require('./eppSessionVerification.cjs');
const {captureAuthBrowser} = require('./authBrowserLifecycle.cjs');
const {runNodeScript, limitConcurrency} = require('./authKeepAliveRunner.cjs');
const {canonical} = require('./authBundleContent.cjs');
const {writeJsonAtomically} = require('./atomicJson');

const EPP_RECOVERY_TIMEOUT_MS=25*60000;
const TRANSIENT_VERIFY = new Set(['NETWORK_ERROR','EPP_VERIFY_UNAVAILABLE','EPP_VERIFICATION_DEADLINE','EPP_NAVIGATION_OR_RENDER_TIMEOUT']);
const AUTH_INVALID = new Set(['SERVER_IDENTITY_NOT_PROVEN','SERVER_AUTH_REJECTED']);
const EXTERNAL = new Set(['PE_VIP_MEMBERSHIP_REQUIRED','PRODUCTION_NAVIGATION_BLOCKED','UNAPPROVED_NAVIGATION_BLOCKED','VERIFICATION_CODE_REJECTED','VERIFICATION_CODE_GATE','CORPORATE_ACTIVATION_REQUIRED','EPP_ENTITLEMENT_NOT_PROVEN','SAMSUNG_ACCOUNT_SECURITY_BLOCKED','COMMERCE_CONTENT_NOT_RENDERED','EPP_COMMERCE_NOT_RENDERED','EPP_SECOND_IDENTITY_NOT_PROVISIONED','EPP_SECOND_IDENTITY_NOT_INDEPENDENT']);
function checkpointPath(config) { return path.join(sessions.getEppSessionPaths(config).directory, 'keepalive.json'); }
function readCheckpoint(config,{io=fs}={}) {
  try { const files=sessions.getEppSessionPaths(config);
    const state=io.existsSync(checkpointPath(config))?JSON.parse(io.readFileSync(checkpointPath(config),'utf8')):{};
    if(io.existsSync(files.handoff)){const handoff=JSON.parse(io.readFileSync(files.handoff,'utf8'));
      if(handoff.blockedReason&&EXTERNAL.has(handoff.blockedReason))return {...state,human:handoff.attemptState==='HUMAN_PENDING',cleanupPending:handoff.attemptState==='ENDED',blockedReason:handoff.blockedReason,blockerObservedAt:handoff.blockedAt};
      if(handoff.attemptState==='ENDED')return {...state,human:false,cleanupPending:true};
      if(handoff.attemptState==='HUMAN_PENDING'&&handoff.endedStage==='EPP_ACCESS'&&config.accessMode==='verification-code'&&config.verificationCode&&!handoff.corporateLinkRequestedAt)return {...state,human:false,cleanupPending:true};
      return {...state,human:true};
    }
    return state;
  }
  catch (error) { if (error.code === 'ENOENT') return {}; throw new Error('EPP keep-alive checkpoint is invalid; no refresh authorized.'); }
}
function normalizedSnapshot(snapshot) {
  return {storageState:{...snapshot.storageState,
    cookies:[...snapshot.storageState.cookies].sort((a,b)=>(a.domain+a.path+a.name).localeCompare(b.domain+b.path+b.name)),
    origins:[...snapshot.storageState.origins].sort((a,b)=>a.origin.localeCompare(b.origin))},sessionStorage:snapshot.sessionStorage};
}
function makeBundle(config,snapshot) {
  if (!snapshot.proof?.userAccepted || !snapshot.proof?.accessAccepted) throw new Error('Unproven EPP state cannot replace a bundle.');
  return {schemaVersion:1,store:'EPP',market:config.market,environment:config.environment,authSlot:config.authSlot||'primary',root:config.rootUrl.href,
    snapshot:{...normalizedSnapshot(snapshot),proof:snapshot.proof}};
}
function contentHash(bundle) {return crypto.createHash('sha256').update(JSON.stringify(canonical(bundle))).digest('hex');}
function bundlePath(config) { return path.resolve('playwright/.session-packages/epp',`${config.market.toLowerCase()}-${config.environment.toLowerCase()}-${config.authSlot||'primary'}${config.programNamespace?'-'+config.programNamespace:''}-session-bundle.json`); }
function validateBundle(config,bundle) {
  if (bundle.schemaVersion!==1||bundle.store!=='EPP'||bundle.market!==config.market||bundle.environment!==config.environment||bundle.root!==config.rootUrl.href||bundle.authSlot!==(config.authSlot||'primary')||!bundle.snapshot?.proof?.userAccepted||!bundle.snapshot?.proof?.accessAccepted||!Array.isArray(bundle.snapshot?.storageState?.cookies)||!Array.isArray(bundle.snapshot?.storageState?.origins)||!bundle.snapshot?.sessionStorage||Array.isArray(bundle.snapshot.sessionStorage)) throw new Error('EPP bundle identity/programme mismatch.');
  return {storageState:bundle.snapshot.storageState,sessionStorage:bundle.snapshot.sessionStorage};
}
function packageBundle(config,bundle) {
  validateBundle(config,bundle);
  const file=bundlePath(config);fs.mkdirSync(path.dirname(file),{recursive:true});
  if(fs.existsSync(file)){const old=JSON.parse(fs.readFileSync(file,'utf8'));validateBundle(config,old);if(contentHash(old)===contentHash(bundle))return file;}
  writeJsonAtomically(file,bundle);return file;
}
async function verify(config,snapshot) {
  try {
    const proved=await verifyEppSnapshot(config,snapshot,{expectedEmail:sessions.getPrimaryEppCredentials(config).email,timeout:60000});
    return {status:'HEALTHY',snapshot:proved,proof:proved.proof};
  } catch (error) {
    const reason=error.eppReason||'EPP_VERIFY_UNAVAILABLE';
    return {status:AUTH_INVALID.has(reason)?'INVALID':EXTERNAL.has(reason)?'BLOCKED':'UNPROVEN',reason,proof:error.eppProof};
  }
}
async function refresh(config,env,{resumeOnly=false,onHuman=()=>{}}={}, {runScript=runNodeScript}={}) {
  let result,tail='';
  const output=chunk=>{
    tail=(tail+String(chunk)).slice(-12000);
    if (/CAPTCHA\/MFA requires human completion|HUMAN_REQUIRED|SECOND.*QR/i.test(String(chunk))) onHuman();
  };
  const child=await runScript('scripts/auth-epp-maintenance-child.cjs',{...env,[`${config.market}_EPP_AUTH_SLOT`]:config.authSlot||'primary',[`${config.market}_QST_ENVIRONMENT`]:config.environment,[`${config.market}_EPP_PROGRAM`]:config.program,EPP_KEEPALIVE_MARKET:config.market,EPP_KEEPALIVE_ENVIRONMENT:config.environment,EPP_AUTH_SLOT:config.authSlot||'primary',EPP_AUTH_MAINTENANCE:'1',EPP_AUTH_RESUME_ONLY:resumeOnly?'1':'0',EPP_AUTH_INTERACTIVE_TIMEOUT_MS:'600000'}, {timeoutMs:EPP_RECOVERY_TIMEOUT_MS,stdout:output,stderr:output});
  const line=tail.split(/\r?\n/).findLast(value=>value.startsWith('EPP_AUTH_RESULT '));
  try { result=JSON.parse(line.slice(16)); } catch { result={status:child.code===79?'HUMAN_REQUIRED':child.code===78?'BLOCKED':'UNPROVEN',reason:'EPP_REFRESH_NOT_PROVEN'}; }
  return result;
}
async function maintainIdentity(config,{allowRefresh=false,publish=false,retrySecurityBlocked=false,env=process.env,onProgress=()=>{}}={},dependencies={}) {
  const d={verify,refresh,load:sessions.loadEppSession,persist:sessions.persistVerifiedEppSession,acquire:sessions.acquireEppLease,read:readCheckpoint,save:(cfg,state)=>writeJsonAtomically(checkpointPath(cfg),state),clearHandoff:cfg=>fs.rmSync(sessions.getEppSessionPaths(cfg).handoff,{force:true}),capture:cfg=>captureAuthBrowser({market:cfg.market.toLowerCase(),environment:cfg.environment,slot:cfg.authSlot||'primary'},{profilesRoot:path.dirname(sessions.getEppSessionPaths(cfg).profile)}),package:packageBundle,publish:require('./eppJenkinsBundle.cjs').publishBundle,...dependencies};
  const base={market:config.market,environment:config.environment,slot:config.authSlot||'primary',store:'EPP',program:config.rootUrl.pathname};
  let lease,owned,checkpoint;
  const finish=(status,reason,extra={})=>({...base,status,...(reason?{reason}:{}),...extra});
  const closeRecordedDenial=async reason=>{
    if(!allowRefresh)return;
    // Persist the failure before closing. Cleanup is not authentication and
    // must never turn an external entitlement denial into HEALTHY.
    checkpoint={...checkpoint,blockedReason:reason};d.save(config,checkpoint);
    if(!owned)owned=await d.capture(config);
    if(await owned?.closeBlockedEpp?.({rootUrl:config.rootUrl.href,reason,recordedReason:checkpoint.blockedReason,humanRequired:checkpoint.human===true})){
      d.clearHandoff(config);checkpoint={...checkpoint,human:false};d.save(config,checkpoint);base.browserClosed=true;
    }
  };
  try {
    // A historical programme restriction forbids *login recovery*, not read-only
    // verification of a valid session already owned by the exact S2 programme.
    // The verifier retains the staging/Production navigation guard.
    const policyReason=config.programPolicy?.allowAutomaticRetry===false&&['BLOCKED_CALLBACK_TO_PRODUCTION','BLOCKED_EXTERNAL','STORE_FRONT_RENDER_BLOCKED','ENTITLEMENT_OR_STOREFRONT_RENDER_BLOCKED','VERIFICATION_CODE_REJECTED','PROGRAM_CONTEXT_NOT_PROVEN'].includes(config.programPolicy.knownStatus)?config.programPolicy.knownStatus:null;
    lease=d.acquire(config,env,{purpose:'keepalive'});checkpoint=d.read(config);
    if(checkpoint.cleanupPending)d.save(config,checkpoint);
    const runtimeEnv={...env,...lease.env};
    const existing=d.load(config);
    base.session=existing.storageState.cookies.length||existing.storageState.origins.length?'FOUND':'NOT_FOUND';
    // A positively ended window must not wait behind slow network verification.
    // Read-only checks and any newer human handoff remain non-destructive.
    if(allowRefresh&&checkpoint.cleanupPending&&!checkpoint.human){
      owned=await d.capture(config);
      if(await owned?.closeEnded?.({rootUrl:config.rootUrl.href,attemptState:'ENDED',humanRequired:false})){
        base.browserClosed=true;await owned.dispose();owned=null;d.clearHandoff(config);
        checkpoint={...checkpoint,cleanupPending:false,human:false};d.save(config,checkpoint);
      }
    }
    let outcome=await d.verify(config,existing),recovered=false,nativeVerified=false;
    // Retry only the read-only snapshot check once. An unavailable storefront
    // is never itself permission to launch Account or replace a session.
    if(!checkpoint.human&&outcome.status==='UNPROVEN'&&TRANSIENT_VERIFY.has(outcome.reason))outcome=await d.verify(config,existing);
    if(outcome.status!=='HEALTHY'||checkpoint.human||allowRefresh) {
      owned ||= await d.capture(config);
      if(allowRefresh&&await owned?.closeSecurityBlocked?.(()=>{checkpoint={...checkpoint,human:false,blockedReason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',blockerObservedAt:new Date().toISOString()};d.save(config,checkpoint);d.clearHandoff(config);})){base.browserClosed=true;await owned.dispose();owned=null;if(outcome.status!=='HEALTHY'&&!retrySecurityBlocked)return finish('BLOCKED','SAMSUNG_ACCOUNT_SECURITY_BLOCKED',{proof:outcome.proof});}
      if(allowRefresh&&await owned?.closeRejected?.()){await owned.dispose();owned=null;checkpoint={...checkpoint,human:false};d.clearHandoff(config);d.save(config,checkpoint);}

      const native=await owned?.readEppSnapshot(config.rootUrl.href);
      if(native){const inspected=await d.verify(config,native);if(inspected.status==='HEALTHY'){outcome=inspected;recovered=true;nativeVerified=true;}else if(inspected.status!=='INVALID'){
        // A current programme gate or inconclusive native check cannot justify
        // replaying login based on an older rejected exported snapshot.
        outcome=inspected;
      }}
    }
    const reviewSecurity=checkpoint.blockedReason==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED'&&require('./authSecurityRecovery.cjs').canRetrySecurityDenial({observedAt:checkpoint.blockerObservedAt,automaticAttemptedAt:checkpoint.securityAutomaticRetryAt,operatorRequested:retrySecurityBlocked});
    const priorRecoverableGate=reviewSecurity||['CORPORATE_ACTIVATION_REQUIRED','COMMERCE_CONTENT_NOT_RENDERED','EPP_COMMERCE_NOT_RENDERED','EPP_REFRESH_NOT_PROVEN','EPP_HANDOFF_NOT_READY','EPP_HANDOFF_BROWSER_MISSING','AUTHORIZATION_EXPIRED'].includes(checkpoint.blockedReason);
    let confirmedInvalid=false;
    if(outcome.status==='INVALID'&&(!checkpoint.blockedReason||priorRecoverableGate)) {
      const second=await d.verify(config,existing);
      confirmedInvalid=second.status==='INVALID'&&second.reason===outcome.reason&&AUTH_INVALID.has(second.reason);
      outcome=second.status==='INVALID'&&second.reason===outcome.reason?second:second.status==='HEALTHY'?second:{status:second.status==='BLOCKED'?'BLOCKED':'UNPROVEN',reason:second.reason||'EPP_VERIFY_DISAGREEMENT'};
    }
    // A corporate/render gate saved during an older identity is not evidence
    // of a current entitlement/render denial. Two matching invalid checks may
    // authorize ONE official login; maintenance still cannot request activation.
    if(priorRecoverableGate&&confirmedInvalid&&allowRefresh&&!policyReason){
      checkpoint={...checkpoint,blockedReason:null,...(reviewSecurity?{securityReviewAt:new Date().toISOString(),...(!retrySecurityBlocked?{securityAutomaticRetryAt:new Date().toISOString()}:{})}:{})};d.save(config,checkpoint);
    }
    if(outcome.status!=='HEALTHY') {
      if(outcome.status==='BLOCKED')await closeRecordedDenial(outcome.reason);
      // Never initiate Account login for restricted programmes. Still report
      // the observed verifier result to distinguish policy from live evidence.
      if(policyReason)return finish('BLOCKED',outcome.status==='BLOCKED'?outcome.reason:policyReason,{blockerSource:outcome.status==='BLOCKED'?'CURRENT':'PROGRAM_POLICY',currentReason:outcome.reason||'SESSION_NOT_VERIFIED',programPolicyReason:policyReason,proof:outcome.proof,loginAttempts:0,session:base.session});
      if(outcome.status==='BLOCKED') {d.save(config,{...checkpoint,blockedReason:outcome.reason});return finish('BLOCKED',outcome.reason,{proof:outcome.proof});}
      if(checkpoint.blockedReason)return finish('BLOCKED',checkpoint.blockedReason,{proof:outcome.proof,blockerSource:'CHECKPOINT',currentReason:outcome.reason,blockerObservedAt:checkpoint.blockerObservedAt,loginAttempts:0});
      const activeHuman=!!(checkpoint.human&&owned&&(typeof owned.hasAccountHandoff!=='function'||await owned.hasAccountHandoff()));
      // Resume an audited existing human handoff only; never start a new login
      // because a network/context check was inconclusive.
      if(outcome.status!=='INVALID'&&!(activeHuman&&allowRefresh)){
        // A checkpoint can outlive its browser after reboot. Do not ask the
        // operator to solve a nonexistent challenge or hide a current timeout.
        // Keep the handoff audit for a later verified recovery; never relog
        // merely because the snapshot could not be checked.
        const pendingHuman=activeHuman;
        return finish(pendingHuman?'HUMAN_REQUIRED':'UNPROVEN',pendingHuman?'EPP_HUMAN_PENDING':outcome.reason,{proof:outcome.proof});
      }
      if(!allowRefresh||config.programPolicy?.allowAutomaticRetry===false)return finish(activeHuman?'HUMAN_REQUIRED':'BLOCKED',activeHuman?'EPP_HUMAN_PENDING':'EPP_AUTH_RECOVERY_REQUIRED',{proof:outcome.proof});
      if(checkpoint.human&&!owned&&outcome.status!=='INVALID')return finish('HUMAN_REQUIRED','EPP_HANDOFF_BROWSER_MISSING');
      // With no retained browser, two definitive invalid checks authorize one
      // fresh recovery. An old handoff must not prevent recovery forever.
      if(confirmedInvalid&&checkpoint.human&&owned?.hasAccountHandoff&&!await owned.hasAccountHandoff()){checkpoint={...checkpoint,human:false};d.save(config,checkpoint);d.clearHandoff(config);}
      let recovery=await d.refresh(config,runtimeEnv,{resumeOnly:activeHuman,onHuman:()=>{checkpoint={...checkpoint,human:true};d.save(config,checkpoint);onProgress({...base,status:'HUMAN_REQUIRED',reason:'EPP_HUMAN_PENDING'});}});
      if(recovery.status==='UNPROVEN'&&recovery.reason==='EPP_REFRESH_NOT_PROVEN'&&recovery.phase==='SAMSUNG_ACCOUNT') {
        // A late provider denial can outlive an inconclusive child result.
        // Inspect only the owned native attempt; an ordinary timeout or live
        // CAPTCHA cannot be reclassified without the exact blocked-page proof.
        await owned?.dispose();owned=null;
        let denied;
        try {
          denied=await d.capture(config);
          if(await denied?.closeSecurityBlocked?.(()=>{checkpoint={...checkpoint,human:false,blockedReason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',blockerObservedAt:new Date().toISOString()};d.save(config,checkpoint);})) {
            base.browserClosed=true;d.clearHandoff(config);
            recovery={...recovery,status:'BLOCKED',reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED'};
          }
        } finally {await denied?.dispose?.();}
      }
      if(recovery.status!=='REFRESHED') {
        if(recovery.status!=='HUMAN_REQUIRED'){checkpoint={...checkpoint,human:false};d.save(config,checkpoint);}
        if(recovery.reason==='AUTHORIZATION_EXPIRED'){d.clearHandoff(config);d.save(config,{...checkpoint,human:false,blockedReason:null});}
        if(recovery.status==='HUMAN_REQUIRED')d.save(config,{...checkpoint,human:true});
        if(recovery.status==='BLOCKED') {
          checkpoint={...checkpoint,human:false,blockedReason:recovery.reason,...(recovery.reason==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED'?{blockerObservedAt:new Date().toISOString()}:{})};
          d.save(config,checkpoint);
          await owned?.dispose();owned=null;
          await closeRecordedDenial(recovery.reason);
          if(recovery.reason==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED'&&!base.browserClosed) {
            let denied;
            try {denied=await d.capture(config);if(await denied?.closeSecurityBlocked?.(()=>d.save(config,checkpoint)))d.clearHandoff(config);}
            finally {await denied?.dispose?.();}
          }
        }
        return finish(recovery.status,recovery.reason,{...(recovery.phase?{phase:recovery.phase}:{}),...(recovery.kind?{kind:recovery.kind}:{})});
      }
      outcome=await d.verify(config,d.load(config));
      if(outcome.status!=='HEALTHY')return finish(outcome.status==='BLOCKED'?'BLOCKED':'UNPROVEN',outcome.reason);
      recovered=true;
      // A fresh recovery can create Chrome after the initial capture. The
      // child closing it is not guaranteed: recapture any survivor and prove
      // that exact browser before closing it, never a newer human challenge.
      await owned?.dispose();
      owned=await d.capture(config);
      nativeVerified=false;
      if(owned){
        const native=await owned.readEppSnapshot(config.rootUrl.href);
        if(!native)return finish('UNPROVEN','EPP_NATIVE_CLOSE_NOT_PROVEN');
        const checked=await d.verify(config,native);
        if(checked.status!=='HEALTHY')return finish('UNPROVEN','EPP_NATIVE_CLOSE_NOT_PROVEN');
        outcome=checked;nativeVerified=true;
      }
    }
    // Verification includes exact programme, server FIRST/SECOND identity and UI.
    d.persist(config,outcome.snapshot);
    // The authenticated snapshot is safely exported. Browser lifetime must
    // not depend on Jenkins publication; a publishing failure keeps its own
    // acknowledgement/retry state without leaving an authenticated window.
    if(owned&&nativeVerified)await owned.closeVerified();
    if(!owned||nativeVerified){
      d.clearHandoff(config);
      checkpoint={...checkpoint,human:false,blockedReason:null};
      d.save(config,checkpoint);
    }
    const bundle=makeBundle(config,outcome.snapshot),hash=contentHash(bundle);
    const file=await d.package(config,bundle);
    let published=false;
    if(publish&&checkpoint.publishedHash!==hash){try{await d.publish(config,file,env);published=true;}catch{return finish('PUBLISH_FAILED','EPP_BUNDLE_PUBLISH_FAILED');}}
    const humanPending=!!(checkpoint.human&&owned&&!nativeVerified);
    if(!humanPending)d.clearHandoff(config);
    d.save(config,{...checkpoint,human:humanPending,blockedReason:null,securityAutomaticRetryAt:null,contentHash:hash,...(published?{publishedHash:hash}:{})});
    return finish(recovered?'REFRESHED':'KEEP_ALIVE_OK',null,{action:recovered?'REFRESHED':'SESSION_REUSED',proof:outcome.proof,bundleChanged:checkpoint.contentHash!==hash,published,...(humanPending?{humanPending:true}:{})});
  } catch(error) { return finish(error.code==='AUTH_BUSY'?'BUSY':'UNPROVEN',error.code==='AUTH_BUSY'?'EPP_IDENTITY_BUSY':['EPP_NATIVE_SNAPSHOT_TIMEOUT','AUTH_BROWSER_CLOSE_TIMEOUT'].includes(error.code)?error.code:'EPP_MAINTENANCE_UNPROVEN'); }
  finally {try {await owned?.dispose();} finally {lease?.release();}}
}
async function runCycle({environment='S2',markets=['MX','PE','CO','CL'],slot='primary',onProgress=()=>{},...options}={},dependencies={}) {
  // FIRST programmes are isolated by market leases. A human gate in one
  // market must not starve the other FIRST recoveries. SECOND remains a
  // separate CLI phase guarded by firstPhaseReady, never mixed into this wave.
  let processCleanup;try{processCleanup=await (dependencies.reapVerifiers||(async()=>({tracked:0,active:0,closed:0,absent:0,unproven:0})))();}catch{processCleanup={unproven:1};}
  const lane=limitConcurrency(4),verificationLane=limitConcurrency(2),recoveryLane=limitConcurrency(slot==='primary'?4:1),results=[];
  const performRefresh=dependencies.refresh||refresh;
  const scopedDependencies={...dependencies,verify:(...args)=>verificationLane(()=>(dependencies.verify||verify)(...args)),refresh:(config,env,recoveryOptions)=>recoveryLane(()=>performRefresh(config,env,recoveryOptions))};
  await Promise.all(markets.map(market=>lane(async()=>{
    let configured=false;
    try {const scoped={...options.env,ENVIRONMENT:environment,EPP_AUTH_SLOT:slot};
      if(environment==='S2'&&!scoped[`${market}_EPP_PROGRAM`]&&!scoped.EPP_PROGRAM)scoped[`${market}_EPP_PROGRAM`]=S2_OPERATIONAL_PROGRAMMES[market];
      const config=getEppConfig(market,scoped);configured=true;
      onProgress({market,environment,slot,status:'VERIFYING'});
      const result=await maintainIdentity(config,{...options,onProgress},scopedDependencies);

      results.push(result);onProgress(result);
    } catch(error) {results.push({market,environment,slot,store:'EPP',status:!configured?'BLOCKED':error.code==='AUTH_BUSY'?'BUSY':'UNPROVEN',reason:!configured?'UNSUPPORTED_EPP_IDENTITY':error.code==='AUTH_BUSY'?'EPP_IDENTITY_BUSY':'EPP_MAINTENANCE_CLEANUP_FAILED'});}
  })));
  results.sort((a,b)=>markets.indexOf(a.market)-markets.indexOf(b.market));
  return {environment,store:'EPP',identities:results,processCleanup,ok:!processCleanup.unproven&&results.every(r=>['KEEP_ALIVE_OK','REFRESHED'].includes(r.status))};
}
module.exports={EPP_RECOVERY_TIMEOUT_MS,AUTH_INVALID,EXTERNAL,makeBundle,validateBundle,contentHash,packageBundle,bundlePath,readCheckpoint,verify,refresh,maintainIdentity,runCycle};
