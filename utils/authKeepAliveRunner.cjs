const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { acquireRefreshLock } = require('./authRefreshRunner.cjs');
const { acquireMarketLease } = require('./authMarketLease.cjs');
const { normalizeEnvironment } = require('./authRefreshAllRunner.cjs');
const { sessionContentHash } = require('./authBundleContent.cjs');
const { writeJsonAtomically } = require('./atomicJson');
const { VERIFICATION_ISSUES } = require('./authVerificationResult.cjs');
const MARKET_SLOTS = Object.freeze({ mx: Object.freeze(['primary','second']), pe: Object.freeze(['primary']), co: Object.freeze(['primary','second']), cl: Object.freeze(['primary']) });
const PACKAGE_SCRIPTS = Object.fromEntries(Object.keys(MARKET_SLOTS).map(m => [m, `scripts/auth-package-${m}.cjs`]));
const PUBLISH_SCRIPTS = { mx: 'scripts/auth-publish-jenkins.cjs', pe: 'scripts/auth-publish-jenkins-pe.cjs', co: 'scripts/auth-publish-jenkins-co.cjs', cl: 'scripts/auth-publish-jenkins-cl.cjs' };
const sessionBundlePath = (market, environment) => path.resolve('playwright/.session-packages', `${market}-${environment.toLowerCase()}-session-bundle.json`);
function fileHash(file, { exists = fs.existsSync, read = fs.readFileSync } = {}) { return exists(file) ? crypto.createHash('sha256').update(read(file)).digest('hex') : null; }
function readCheckpoint(market, environment) {
  const file = path.resolve('playwright/.auth', `.keepalive-${market}-${environment.toLowerCase()}.json`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw new Error('Keep-alive checkpoint is unreadable; refusing to lose pending publication.'); }
}
function saveCheckpoint(market, environment, state) {
  writeJsonAtomically(path.resolve('playwright/.auth', `.keepalive-${market}-${environment.toLowerCase()}.json`), state);
}
function identityEnv(market, environment, slot, baseEnv = process.env) {
  if (!MARKET_SLOTS[market]?.includes(slot)) throw new Error('Unsupported keep-alive identity.');
  const upper = market.toUpperCase();
  const env = { ...baseEnv, ENVIRONMENT: environment, [`${upper}_QST_ENVIRONMENT`]: environment, [`${upper}_AUTH_SLOT`]: slot, AUTH_REFRESH_SLOT: slot, AUTH_KEEPALIVE: '1', [`${upper}_AUTH_AUTO_RENEW`]: '0', REGISTERED_AUTH_REHYDRATE: '0', JENKINS_AUTH_PUBLISH: '0' };
  if (market !== 'mx') delete env.MX_AUTH_SLOT;
  if (slot === 'second') env[`${upper}_AUTH_MANUAL`] = '1';
  return env;
}
function runNodeScript(script, env, { spawnChild = spawn, timeoutMs = 240000, stdout = () => {}, stderr = () => {}, verifierCleanupMs = 45000, verifierDrainMs = 2000 } = {}) {
  return new Promise((resolve, reject) => {
    const args = env.AUTH_MARKET_LEASE ? ['scripts/auth-leased-child.cjs', script] : [script];
    const child = spawnChild(process.execPath, args, { env, stdio: ['ignore','pipe','pipe'], windowsHide: true });
    let audit, handoff, lineBuffer = '', errorTail = '', diagnostic = null, structuredIssue = false;
    // Only the short-lived Base Store verifier. Never shorten a human login,
    // handoff, package or publication on the strength of a line of output.
    const verifier = env.AUTH_KEEPALIVE === '1' && /^scripts\/auth-verify-(?:co|cl|mx|pe)\.cjs$/.test(script);
    let timedOut = false, exited = false, cleanupTimer, drainTimer;
    const expire = () => {
      if (timedOut || exited) return;
      timedOut = true;
      child.kill('SIGTERM');
    };
    const timer = setTimeout(expire, timeoutMs);
    // Output is consumed but never retained in returned results/checkpoints.
    child.stdout?.on('data', chunk => {
      const lines = (lineBuffer + String(chunk)).split(/\r?\n/); lineBuffer = lines.pop().slice(-2048);
      for (const line of lines) if (line.startsWith('AUTH_HEALTH_AUDIT ')) {
        try {
          const value = JSON.parse(line.slice('AUTH_HEALTH_AUDIT '.length));
          if (Number.isInteger(value.accountPages) && value.accountPages >= 0 && typeof value.statePersisted === 'boolean') {
            audit = {accountPages:value.accountPages,statePersisted:value.statePersisted};
            // The audit immediately precedes disconnect (5s) and owned server
            // shutdown (30s). It is not proof that the verifier exited cleanly.
            if (verifier && !cleanupTimer && !exited) cleanupTimer = setTimeout(expire, verifierCleanupMs);
          }
        } catch {}
      }
      else if(line.startsWith('AUTH_HEALTH_ISSUE ')) {
        try { const value = JSON.parse(line.slice('AUTH_HEALTH_ISSUE '.length)); if (VERIFICATION_ISSUES.includes(value.reason)) { diagnostic = value.reason; structuredIssue = true; } } catch {}
      }
      else if(line.startsWith('AUTH_HANDOFF_AUDIT ')) {
        try { const value=JSON.parse(line.slice('AUTH_HANDOFF_AUDIT '.length)); if(typeof value.passwordAttempted==='boolean')handoff={passwordAttempted:value.passwordAttempted,...(['NONE','READY','CHALLENGE'].includes(value.emailPhase)?{emailPhase:value.emailPhase}:{})}; } catch {}
      }
      stdout(String(chunk));
    });
    child.stderr?.on('data', chunk => {
      const text = String(chunk);
      errorTail=(errorTail+text).slice(-4096);
      if (structuredIssue) { stderr(text); return; }
      if (errorTail.includes('SAMSUNG_ACCOUNT_SECURITY_BLOCKED')) { diagnostic = 'SAMSUNG_ACCOUNT_SECURITY_BLOCKED'; structuredIssue = true; }
      else if (text.includes('[auth:lease]')) diagnostic = 'CHILD_LEASE_ENTRY';
      else if (/AUTH RECOVERY REQUIRED/.test(text)) diagnostic = 'AUTH_RECOVERY_REQUIRED';
      else if (/profile menu did not open|authenticated logout control was not rendered/.test(text)) diagnostic = 'AUTH_NOT_PROVEN';
      else if (/net::ERR_|ECONNRESET|ECONNREFUSED|ENOTFOUND/.test(text)) diagnostic = 'NETWORK_ERROR';
      else { const kind = /\b(SyntaxError|ReferenceError|TypeError|TimeoutError)\b/.exec(text); if (kind) diagnostic = kind[1]; }
      stderr(text);
    });
    const stop = signal => child.kill(signal);
    const interrupt = () => stop('SIGINT'), terminate = () => stop('SIGTERM');
    process.once('SIGINT', interrupt); process.once('SIGTERM', terminate);
    const cleanup = () => {
      clearTimeout(timer); clearTimeout(cleanupTimer); clearTimeout(drainTimer);
      process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', terminate);
    };
    child.once('error', () => { cleanup(); reject(new Error('Keep-alive child could not start.')); });
    const complete = (code, signal) => {
      cleanup();
      if (verifier && timedOut && !structuredIssue) diagnostic = 'VERIFICATION_TIMEOUT';
      resolve({ code: code ?? 1, signal: signal || null, timedOut, audit, handoff, diagnostic });
    };
    child.once('close', complete);
    if (verifier) child.once('exit', (_code, signal) => {
      // An inherited Windows pipe can outlive Node. Wait for normal close
      // first. Only after proven process exit may we abandon our own pipe
      // readers. A truncated result is never accepted as a healthy session.
      exited = true;
      clearTimeout(timer); clearTimeout(cleanupTimer);
      drainTimer = setTimeout(() => {
        timedOut = true;
        child.removeListener('close', complete);
        child.stdout?.destroy();
        child.stderr?.destroy();
        complete(21, signal);
      }, verifierDrainMs);
    });
  });
}
async function verifyIdentity({ market, environment, slot, env = process.env, attempts = 2 }, { acquire = acquireRefreshLock, runScript = runNodeScript, log = console.log, pause = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  let release;
  try { release = acquire(market, environment, slot); }
  catch (e) { if (e.code === 'AUTH_BUSY' || /already active/i.test(e.message)) return { market, environment, slot, status: 'BUSY', attempts: 0 }; throw e; }
  try {
    const outcomes = [], diagnostics = [], audits = [];
    let limit = Math.min(2, attempts);
    for (let attempt = 1; attempt <= limit; attempt++) {
      log(`[keepalive:${market}] ${environment} ${slot} verify ${attempt}/${limit}`);
      const result = await runScript(`scripts/auth-verify-${market}.cjs`, identityEnv(market, environment, slot, env), { timeoutMs: 240000 });
      if (result.code === 0 && !result.timedOut && !result.signal && result.audit?.statePersisted && result.audit?.accountPages === 0) return { market, environment, slot, status: 'HEALTHY', attempts: attempt, code: 0, audit: result.audit };
      diagnostics.push(result.diagnostic || null); audits.push(result.audit || null);
      outcomes.push(result.timedOut || result.signal ? 21 : result.code === 0 ? 22 : result.code);
      // A supervisor timeout or an interrupted child cannot confirm logout.
      // Yield this slot until the next cycle instead of stacking a second
      // full process deadline on the same market lease.
      if (result.timedOut || result.signal) break;
      // At logon a failed startup probe can precede a positive signed-out
      // result. Confirm that result once more instead of stranding an expired
      // identity as UNPROVEN for the whole cycle. Only two consecutive
      // positively invalid checks may ever authorize an interactive refresh.
      if (attempt === 2 && outcomes[0] !== 20 && outcomes[1] === 20) limit = 3;
      if (attempt < limit) await pause(1500);
    }
    // A mixed network/invalid result cannot establish persistent expiration.
    const status = outcomes.length >= 2 && outcomes.slice(-2).every(code => code === 20) ? 'NEEDS_REFRESH' : outcomes.every(code => code === 21) ? 'TRANSIENT_ERROR' : 'UNPROVEN';
    const decisiveDiagnostics = status === 'NEEDS_REFRESH' ? diagnostics.slice(-2) : diagnostics;
    const reason = decisiveDiagnostics.length && decisiveDiagnostics.every(value => value === decisiveDiagnostics[0]) && VERIFICATION_ISSUES.includes(decisiveDiagnostics[0]) ? decisiveDiagnostics[0] : null;
    return { market, environment, slot, status, attempts: outcomes.length, code: outcomes.at(-1), verifyCodes: outcomes, diagnostics, audits, ...(reason ? { reason } : {}) };
  } finally { release(); }
}
async function recoverIdentity({ market, environment, slot, env = process.env }, { runScript = runNodeScript, log = console.log, onEvent = () => {}, securityGate=require('./authBrowserLifecycle.cjs').authBrowserSecurityGate } = {}) {
  const runtimeEnv = identityEnv(market, environment, slot, env);
  const security=await securityGate({market,environment,slot});
  if(security?.reason==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED')return {market,environment,slot,status:'HUMAN_REQUIRED',reason:security.reason,code:78,humanPending:true,passwordAttempted:true,emailPhase:'NONE'};
  delete runtimeEnv.AUTH_KEEPALIVE; // Refresh has its own fresh verify and normal interactive contract.
  runtimeEnv[`${market.toUpperCase()}_AUTH_INTERACTIVE_TIMEOUT_MS`] = String(Math.min(600000, Number(env.AUTH_KEEPALIVE_INTERACTIVE_TIMEOUT_MS || 600000)));
  log(`[keepalive:${market}] ${environment} ${slot} REFRESH (two positively invalid checks)`);
  let informed = false;
  const onOutput = chunk => {
    if (informed) return;
    const gate = /HUMAN_REQUIRED (CAPTCHA|MFA)\b/.exec(chunk)?.[1];
    if (!gate && !/CAPTCHA\/MFA requires human completion|manual mode|Complete login\/CAPTCHA|Complete Samsung Account login\/CAPTCHA/.test(chunk)) return;
    informed = true;
    const action = gate || 'verificação humana';
    log(`[keepalive:${market}] ${slot==='primary'?'FIRST':'SECOND'} · HUMAN_REQUIRED · login pausado para ${action} na janela dedicada. Não abra outro refresh.`);
    try { onEvent({ market, slot, status:'HUMAN_REQUIRED' }); } catch {}
  };
  const result = await runScript(`scripts/auth-refresh-${market}.cjs`, runtimeEnv, { timeoutMs: 900000, stdout: onOutput, stderr: onOutput });
  const status = result.diagnostic==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED'?'HUMAN_REQUIRED':result.code === 0 && !result.timedOut && !result.signal ? 'RECOVERED' : result.code === 2 ? 'HUMAN_REQUIRED' : result.code === 3 ? 'BUSY' : 'FAILED';
  const reason=VERIFICATION_ISSUES.includes(result.diagnostic)?result.diagnostic:result.diagnostic==='TimeoutError'?'VERIFICATION_TIMEOUT':null;
  return { market, environment, slot, status, code: result.code, ...(reason?{reason}:{}), ...(status==='HUMAN_REQUIRED'||(informed&&status!=='RECOVERED')?{humanPending:true,passwordAttempted:result.handoff?.passwordAttempted??true,emailPhase:result.handoff?.emailPhase||'NONE'}:{}) };
}
async function resumeIdentity({market,environment,slot,env=process.env,passwordAttempted=true,emailPhase='NONE'},{runScript=runNodeScript,verify=verifyIdentity,captureBrowser=require('./authBrowserLifecycle.cjs').captureAuthBrowser,browserClosed=require('./authBrowserLifecycle.cjs').authBrowserClosed,acquire=acquireRefreshLock,securityGate=require('./authBrowserLifecycle.cjs').authBrowserSecurityGate}={}) {
  let release,owned,keep=false,childInvoked=false;
  const base={market,environment,slot};
  try {
    const security=await securityGate(base);
    if(security?.reason==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED')return {...base,status:'HUMAN_REQUIRED',reason:security.reason,humanPending:true,passwordAttempted};
    try {release=acquire(market,environment,slot);}catch{return{...base,status:'BUSY'};}
    owned=await captureBrowser(base);
    if(!owned)return{...base,status:await browserClosed(base)?'HANDOFF_CLOSED':'HUMAN_REQUIRED',passwordAttempted};
    const runtime={...identityEnv(market,environment,slot,env),AUTH_HANDOFF_PASSWORD_ATTEMPTED:passwordAttempted?'1':'0',AUTH_HANDOFF_EMAIL_PHASE:['READY','CHALLENGE'].includes(emailPhase)?emailPhase:'NONE'};
    childInvoked=true;
    const result=await runScript('scripts/auth-resume-human.cjs',runtime,{timeoutMs:90000});
    release();release=null;
    if(result.code===23&&!result.timedOut&&!result.signal)return{...base,status:'HANDOFF_CLOSED',reason:'AUTHORIZATION_EXPIRED'};
    if(result.code!==0||result.timedOut||result.signal)return{...base,status:result.code===2?'HUMAN_REQUIRED':'UNPROVEN',passwordAttempted:result.handoff?.passwordAttempted??true,emailPhase:result.handoff?.emailPhase||'NONE'};
    const proof=await verify({...base,env});
    if(proof.status!=='HEALTHY'||!proof.audit?.statePersisted||proof.audit.accountPages!==0)return{...base,status:'UNPROVEN',passwordAttempted:result.handoff?.passwordAttempted??true};
    const resumed={...proof,status:'RECOVERED'};
    Object.defineProperty(resumed,'_browser',{value:owned});keep=true;
    return resumed;
  } catch{return{...base,status:'UNPROVEN',passwordAttempted:childInvoked?true:passwordAttempted,emailPhase:childInvoked?'NONE':emailPhase};}
  finally {release?.();if(!keep)await owned?.dispose();}
}
async function packageAndPublishMarket({ market, environment, publish, env = process.env, state = {}, beforeHash = null }, { runScript = runNodeScript, hash = fileHash, contentHash = file => sessionContentHash(JSON.parse(fs.readFileSync(file, 'utf8'))), save = saveCheckpoint, log = console.log } = {}) {
  const bundle = sessionBundlePath(market, environment);
  const phaseEnv = identityEnv(market, environment, 'primary', env);
  const packaged = await runScript(PACKAGE_SCRIPTS[market], phaseEnv, { timeoutMs: 60000 });
  if (packaged.code !== 0 || packaged.timedOut || packaged.signal) return { market, status: 'PACKAGE_FAILED', changed: false, published: false };
  const after = hash(bundle);
  if (!after) return { market, status: 'PACKAGE_FAILED', changed: false, published: false };
  const semantic = contentHash(bundle);
  const changed = beforeHash !== after;
  const needsPublish = state.publishedContentHash !== semantic;
  if (!publish || !needsPublish) { log(`[keepalive:${market}] bundle=${changed ? 'changed' : 'same'} publish=${publish ? 'unchanged' : 'disabled'}`); return { market, status: 'READY', changed, published: false, synchronized:!needsPublish, contentHash: semantic, fileHash: after }; }
  const result = await runScript(PUBLISH_SCRIPTS[market], { ...phaseEnv, JENKINS_AUTH_PUBLISH: '1' }, { timeoutMs: 120000 });
  if (result.code !== 0 || result.timedOut || result.signal) return { market, status: 'PUBLISH_FAILED', changed, published: false };
  save(market, environment, { ...state, publishedContentHash: semantic, publishedFileHash: after });
  return { market, status: 'READY', changed, published: true, synchronized:true, contentHash: semantic, fileHash: after };
}
function limitConcurrency(maximum) {
  let active = 0; const pending = [];
  return async action => {
    if (active >= maximum) await new Promise(resolve => pending.push(resolve));
    else active++;
    try { return await action(); }
    finally { const next = pending.shift(); if (next) next(); else active--; }
  };
}
// A healthy storefront is not evidence of a valid session. Only a confirmed
// SAP maintenance page can suppress this cycle's browser checks before leasing.
async function storefrontMaintenance(market, environment, get = fetch) {
  if (environment !== 'S2' || !Object.hasOwn(MARKET_SLOTS, market)) return false;
  const endpoint = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' + market + '/currentConfig';
  const response = await get(endpoint, { redirect: 'manual', signal: AbortSignal.timeout(5000),
    headers: { Origin: 'https://stg2.shop.samsung.com', Referer: 'https://stg2.shop.samsung.com/' } });
  if (response.status !== 503) {
    await response.body?.cancel();
    return false;
  }
  return /<title>\s*SAP Commerce Cloud\s*-\s*Maintenance\s*<\/title>/i.test(await response.text());
}

async function runKeepAliveCycle({ environment = 'S2', markets = Object.keys(MARKET_SLOTS), publish = true, retrySecurityBlocked = false, verifyOnly = false, env = process.env, onEvent = () => {} } = {}, { verify = verifyIdentity, maintenance = verify === verifyIdentity ? storefrontMaintenance : null, recover = recoverIdentity, resume = resumeIdentity, captureBrowser = require('./authBrowserLifecycle.cjs').captureAuthBrowser, browserClosed = require('./authBrowserLifecycle.cjs').authBrowserClosed, finalize = packageAndPublishMarket, acquireMarket = acquireMarketLease, readState = readCheckpoint, saveState = saveCheckpoint, hash = fileHash, log = console.log, now = Date.now, reapVerifiers=async()=>({tracked:0,active:0,closed:0,absent:0,unproven:0}) } = {}) {
  const target = normalizeEnvironment(environment);
  let processCleanup;try{processCleanup=await reapVerifiers();}catch{processCleanup={unproven:1};}
  if (!Array.isArray(markets) || !markets.length || markets.some(m => !MARKET_SLOTS[m])) throw new Error('Unsupported keep-alive market scope.');
  const selected = [...new Set(markets)], verifyLane = limitConcurrency(4), refreshLane = limitConcurrency(4);
  // Observability cannot change authentication, publication or lock outcomes.
  const notify = event => { try { onEvent(event); } catch {} };
  log('[auth:keepalive] ' + target + ': ' + selected.join(',').toUpperCase() + '; two strict checks; FIRST recovery before SECOND.');
  const records = selected.map(market => ({market, checked:MARKET_SLOTS[market].map(slot=>({market,environment:target,slot}))}));
  const fail = (record,status='FAILED') => {record.checked=record.checked.map(({market,environment,slot})=>({market,environment,slot,status}));record.failed=true;};
  try {
    if (maintenance && target === 'S2') {
      await Promise.all(records.map(async record => {
        let unavailable;
        try { unavailable = await maintenance(record.market, target); }
        catch { return; } // Inconclusive network probes fall back to the real verifier.
        if (unavailable !== true) return;
        record.failed = true;
        record.finished = true;
        record.checked = record.checked.map(identity => ({ ...identity, status:'TRANSIENT_ERROR',
          reason:'STOREFRONT_MAINTENANCE', attempts:0, code:21 }));
        for (const identity of record.checked) notify(identity);
        log('[auth:keepalive] ' + record.market.toUpperCase() + ' currentConfig HTTP 503 SAP maintenance. Sessions unchanged.');
      }));
    }
    for (const record of records) {
      if (record.failed) continue;
      try {
        record.release=acquireMarket(record.market,target,{env,purpose:'keepalive'});
        record.env={...env,...record.release.env};
        // Let manual refreshes join as soon as this specific lease exists.
        notify({market:record.market,environment:target,slot:'primary',status:'VERIFYING'});
        record.beforeHash=hash(sessionBundlePath(record.market,target));
        record.state=readState(record.market,target);
      } catch(error) {fail(record,error.code==='AUTH_BUSY'?'BUSY':'FAILED');}
    }
    const verifySlot=async (slot, targets=records)=>Promise.all(targets.filter(r=>!r.failed).flatMap(record=>record.checked.map(async(identity,index)=>{
      if(identity.slot!==slot)return;
      try {record.checked[index]=await verifyLane(async()=>{ notify({...identity,status:'VERIFYING'}); const started=now(); const result=await verify({...identity,env:record.env}); const measured={...result,verifyDurationMs:Math.max(0,now()-started)}; notify(measured); return measured; });}
      catch {record.checked[index]={...identity,status:'FAILED'};}
      // Cleanup is independent of session verification: a network outage must
      // not strand a positively terminal retained window or authorize login.
      if(record.state.human?.[slot]||record.state.pendingClose?.[slot]||record.checked[index].status==='NEEDS_REFRESH'){
        let retained;
        try{
          retained=await captureBrowser({...identity});
          if(await retained?.closeSecurityBlocked?.(()=>{record.state.securityBlocks={...record.state.securityBlocks,[slot]:{reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',at:new Date(now()).toISOString()}};saveState(record.market,target,record.state);})){for(const key of ['human','handoff','pendingClose']){record.state[key]={...record.state[key]};delete record.state[key][slot];}saveState(record.market,target,record.state);}
          else if(await retained?.closeRejected?.()){
            for(const key of ['human','handoff','pendingClose']){record.state[key]={...record.state[key]};delete record.state[key][slot];}
            saveState(record.market,target,record.state);
            notify({...identity,status:'HANDOFF_ENDED',reason:'AUTHORIZATION_EXPIRED'});
          }
        }catch{/* Unknown ownership or closure never authorizes takeover/login. */}
        finally{await retained?.dispose?.().catch(()=>{});}
      }
    })));
    const recoverSlot=async(slot,targets=records)=>{
      for(const record of targets) {
        for(let index=0;index<record.checked.length;index++) {
          const identity=record.checked[index];
          if(identity.slot!==slot)continue;
          const denial=record.state?.securityBlocks?.[slot];
          if(!denial)continue;
          if(['HEALTHY','RECOVERED'].includes(identity.status)) {
            record.state.securityBlocks={...record.state.securityBlocks};
            delete record.state.securityBlocks[slot];
          } else if(!verifyOnly&&identity.status==='NEEDS_REFRESH'&&require('./authSecurityRecovery.cjs').canRetrySecurityDenial({
            observedAt:denial.at,automaticAttemptedAt:record.state.securityReview?.[slot]?.automaticAttemptedAt,
            operatorRequested:retrySecurityBlocked,now:now(),
          })) {
            record.state.securityReview={...record.state.securityReview,[slot]:{
              ...record.state.securityReview?.[slot],at:new Date(now()).toISOString(),previousDenialAt:denial.at,
              ...(!retrySecurityBlocked?{automaticAttemptedAt:new Date(now()).toISOString()}:{}),
            }};
            record.state.securityBlocks={...record.state.securityBlocks};
            delete record.state.securityBlocks[slot];
            for(const key of ['human','handoff','pendingClose']) {
              record.state[key]={...record.state[key]};delete record.state[key][slot];
            }
          } else {
            record.checked[index]={...identity,status:'HUMAN_REQUIRED',reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',humanPending:false};
            notify(record.checked[index]);
          }
          saveState(record.market,target,record.state);
        }
      }

      if(verifyOnly)return;
      const primaryPending=record=>!record.state?.securityBlocks?.primary&&record.checked.some(i=>i.slot==='primary'&&(i.status==='HUMAN_REQUIRED'||i.humanPending||((record.state?.human?.primary||record.state?.pendingClose?.primary)&&!['HEALTHY','RECOVERED'].includes(i.status))));
      let waiting=targets.filter(r=>!r.failed).flatMap(record=>record.checked.map((identity,index)=>({record,identity,index}))).filter(({identity})=>identity.slot===slot&&identity.status==='NEEDS_REFRESH');
      if(!waiting.length)return;
      if(slot==='second') {
        const deferred=waiting.filter(({record})=>primaryPending(record));
        for(const {record,identity,index} of deferred){record.checked[index]={...identity,status:'WAITING_PRIMARY'};notify(record.checked[index]);}
        waiting=waiting.filter(({record})=>!primaryPending(record));
        if(deferred.length)log('[auth:keepalive] FIRST requires human verification; only its own market SECOND renewal remains deferred.');
        if(!waiting.length)return;
      }
      if(slot==='second') log('[auth:keepalive] FIRST phase finished. Starting SECOND renewal only.');
      else log('[auth:keepalive] Starting FIRST renewal only; SECOND login windows are deferred.');
      await Promise.all(waiting.map(({record,identity,index})=>refreshLane(async()=>{
        const {market,environment,slot}=identity;
        if(slot==='second' && primaryPending(record)) {record.checked[index]={market,environment,slot,status:'WAITING_PRIMARY'};notify(record.checked[index]);return;}
        if(record.state.human?.[slot]) {
          const started=now();
          let ended=false;
          try {
            const result=await resume({market,environment,slot,env:record.env,passwordAttempted:record.state.handoff?.[slot]?.passwordAttempted??true,emailPhase:record.state.handoff?.[slot]?.emailPhase||'NONE'});
            if(result.status==='HANDOFF_CLOSED') {
              ended=true;record.state.human={...record.state.human};delete record.state.human[slot];record.state.handoff={...record.state.handoff};delete record.state.handoff[slot];
              notify({market,slot,status:'HANDOFF_ENDED'});
            } else {
            if(typeof result.passwordAttempted==='boolean')record.state.handoff={...record.state.handoff,[slot]:{passwordAttempted:result.passwordAttempted,emailPhase:['READY','CHALLENGE'].includes(result.emailPhase)?result.emailPhase:'NONE'}};
            if(result._browser){record.resumeHandles||={};record.resumeHandles[slot]=result._browser;record.state.pendingClose={...record.state.pendingClose,[slot]:result._browser.fingerprint};}
            record.checked[index]={...result,verifyDurationMs:identity.verifyDurationMs,refreshDurationMs:Math.max(0,now()-started)};
            }
          } catch {record.checked[index]={market,environment,slot,status:'UNPROVEN'};}
          if(!ended){notify(record.checked[index]);return;}
        }
        const recoveryEvent=event=>{
          if(event.status==='HUMAN_REQUIRED') {
            // Persist the gate before waiting: a scheduler timeout or killed
            // parent must not turn the next cycle into another login attempt.
            record.state.human={...record.state.human,[slot]:true};
            record.state.handoff={...record.state.handoff,[slot]:{passwordAttempted:true}};
            saveState(market,target,record.state);
          }
          notify(event);
        };
        try {notify({market,slot,status:'REFRESHING'});const started=now();record.checked[index]={...await recover({market,environment,slot,env:record.env},{onEvent:recoveryEvent}),verifyDurationMs:identity.verifyDurationMs,refreshDurationMs:Math.max(0,now()-started)};notify(record.checked[index]);
        const recovered=record.checked[index];
        if(!['HEALTHY','RECOVERED'].includes(recovered.status)) {
          let childDenial;
          try { childDenial=readState(market,target)?.securityBlocks?.[slot]; }
          catch {record.failed=true;throw Error('Child auth checkpoint could not be reconciled.');}
          if(childDenial?.reason==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED'||recovered.reason==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED') {
            record.state.securityBlocks={...record.state.securityBlocks,[slot]:childDenial||{reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',at:new Date(now()).toISOString()}};
            for(const key of ['human','handoff','pendingClose']){record.state[key]={...record.state[key]};delete record.state[key][slot];}
            record.checked[index]={...recovered,status:'HUMAN_REQUIRED',reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',humanPending:false};
            saveState(market,target,record.state);
            let denied;
            try {denied=await captureBrowser({market,environment,slot});await denied?.closeSecurityBlocked?.(()=>saveState(market,target,record.state));}
            finally {await denied?.dispose?.();}
            notify(record.checked[index]);return;
          }
        }
        if(recovered.status==='HUMAN_REQUIRED'||recovered.humanPending){
          record.state.human={...record.state.human,[slot]:true};
          record.state.handoff={...record.state.handoff,[slot]:{passwordAttempted:recovered.passwordAttempted??record.state.handoff?.[slot]?.passwordAttempted??true,emailPhase:['READY','CHALLENGE'].includes(recovered.emailPhase)?recovered.emailPhase:'NONE'}};
          // Persist the final child audit immediately, before waiting for other
          // markets. A later scheduler interruption must not lose safe resume.
          saveState(market,target,record.state);
        }
        if(['FAILED','HUMAN_REQUIRED','UNPROVEN'].includes(record.checked[index].status)){
          try{const handle=await captureBrowser({market,environment,slot});if(handle){record.resumeHandles||={};record.resumeHandles[slot]=handle;record.state.pendingClose={...record.state.pendingClose,[slot]:handle.fingerprint};saveState(market,target,record.state);}}catch{record.cleanupUnproven=true;}
        }}
        catch {record.checked[index]={market,environment,slot,status:'FAILED'};}
      }).finally(()=>slot==='primary'?finishPrimaryOnly(record):undefined)));
    };
    const finalizeRecords=async targets=>Promise.all(targets.map(async record=>{
      record.final={market:record.market,status:'SKIPPED',published:false};
      if(record.failed)return;
      try {
        const human={...record.state.human};
        const handoff={...record.state.handoff};
        // A user may finish and export the preserved login before this cycle.
        // Fresh health then bypasses resume, but its own window still needs
        // deferred cleanup after package/publication, never before proof.
        for(const result of record.checked.filter(r=>['HEALTHY','RECOVERED'].includes(r.status))) {
          let handle=record.resumeHandles?.[result.slot];
          try {if(!handle)handle=await captureBrowser({market:record.market,environment:target,slot:result.slot});}
          catch {record.cleanupUnproven=true;}
          if(handle){record.resumeHandles||={};record.resumeHandles[result.slot]=handle;record.state.pendingClose={...record.state.pendingClose,[result.slot]:record.state.pendingClose?.[result.slot]||handle.fingerprint};}
        }
        for(const result of record.checked){if(record.state?.securityBlocks?.[result.slot]){delete human[result.slot];delete handoff[result.slot];}else if(result.status==='HUMAN_REQUIRED'||result.humanPending){human[result.slot]=true;handoff[result.slot]={passwordAttempted:result.passwordAttempted??handoff[result.slot]?.passwordAttempted??true,emailPhase:['READY','CHALLENGE'].includes(result.emailPhase)?result.emailPhase:'NONE'};}else if(['HEALTHY','RECOVERED'].includes(result.status)){delete human[result.slot];delete handoff[result.slot];if(record.state.securityReview)delete record.state.securityReview[result.slot];}}
        record.state={...record.state,human,handoff};saveState(record.market,target,record.state);
        const allHealthy=record.checked.every(r=>['HEALTHY','RECOVERED'].includes(r.status));
        let cleanupFailed=!!record.cleanupUnproven;
        // Exported verified state is independent of package/publication outcome.
        if(Object.keys(record.state.pendingClose||{}).length) {
          try {
          const pendingClose={...record.state.pendingClose};
          for(const [slot,fingerprint] of Object.entries(pendingClose)) {
            if(!record.checked.some(result=>result.slot===slot&&['HEALTHY','RECOVERED'].includes(result.status)))continue;
            let handle=record.resumeHandles?.[slot];
            if(!handle)handle=await captureBrowser({market:record.market,environment:target,slot});
            try {if(handle){if(handle.fingerprint!==fingerprint)throw new Error('Retained browser identity changed; preserve pending closure.');await handle.closeVerified();}if(!handle&&!await browserClosed({market:record.market,environment:target,slot}))throw new Error('Retained browser closure is unproven.');delete pendingClose[slot];}
            finally {await handle?.dispose();if(record.resumeHandles)delete record.resumeHandles[slot];}
          }
          // The publisher may have acknowledged a new digest. Preserve that
          // checkpoint instead of overwriting it with the pre-publication copy.
          record.state={...readState(record.market,target),pendingClose};
          saveState(record.market,target,record.state);
          } catch {cleanupFailed=true;}
        }
        if(allHealthy)record.final=await finalize({market:record.market,environment:target,publish,env:record.env,state:readState(record.market,target),beforeHash:record.beforeHash});
        if(cleanupFailed)record.final={...record.final,status:'BROWSER_CLOSE_FAILED'};
        notify({kind:'bundle',...record.final});
      } catch {record.final={market:record.market,status:'FINALIZE_FAILED',published:false};}
    }));
    // Startup must reach all four FIRST login windows before spending time on
    // SECOND health checks. Four independent FIRST gates must not queue behind
    // two ten-minute CAPTCHA waits while holding every market lease.
    const finishPrimaryOnly=record=>MARKET_SLOTS[record.market].includes('second') ? undefined : finishMarket(record);
    const finishMarket=async record=>{
      if(record.finished)return;
      record.finished=true;
      try{await finalizeRecords([record]);}
      finally{
        try{for(const handle of Object.values(record.resumeHandles||{}))await handle.dispose();record.resumeHandles={};}
        catch{record.final={market:record.market,status:'BROWSER_CLOSE_FAILED',published:false};}
        finally{try{record.release?.();record.release=null;}catch{record.final={market:record.market,status:'LEASE_RELEASE_FAILED',published:false};}}
      }
    };
    const verifyPair = async record => {
      await verifySlot('second', [record]);
      const second = record.checked.find(i=>i.slot==='second');
      if (second.status === 'HEALTHY') {
        // Reconcile security flags before publication. HEALTHY cannot open a login.
        await recoverSlot('second', [record]);
        await finishMarket(record);
      }
    };
    // A slow FIRST probe in PE must not retain CL or delay CO's read-only
    // SECOND check. Interactive SECOND recovery still waits for all FIRSTs.
    const verified = new Set();
    await Promise.all(records.map(async record => {
      await verifySlot('primary', [record]);
      if (record.failed) return;
      await recoverSlot('primary', [record]);
      const first = record.checked.find(i=>i.slot==='primary');
      if (['HEALTHY','RECOVERED'].includes(first.status)) {
        verified.add(record);
        if (!MARKET_SLOTS[record.market].includes('second')) {
          await finishMarket(record);
        } else {
          await finalizeRecords([record]); // close FIRST, never publish half a pair
          await verifyPair(record);
        }
      }
    }));
    await Promise.all(records.map(finishPrimaryOnly));
    const pending = records.filter(r=>!r.finished);
    await verifySlot('second', pending.filter(r=>!verified.has(r)));
    // A deferred or completed SECOND must release its own market even when
    // another market is still waiting for a QR. Keep the FIRST phase barrier.
    await Promise.all(pending.map(async record=>{
      await recoverSlot('second', [record]);
      await finishMarket(record);
    }));
  } finally {
    for(const record of records)for(const handle of Object.values(record.resumeHandles||{}))try{await handle.dispose();}catch{}
    for(const record of records)try{record.release?.();}catch{record.final={market:record.market,status:'LEASE_RELEASE_FAILED',published:false};}
  }
  const identities=records.flatMap(r=>r.checked),finalized=records.map(r=>r.final||{market:r.market,status:'SKIPPED',published:false});
  for(const r of identities)log('[auth:keepalive] '+r.market.toUpperCase()+' '+r.slot+': '+r.status);
  for(const r of finalized)log('[auth:keepalive] '+r.market.toUpperCase()+' bundle: '+r.status+', publish='+(r.published?'updated':'unchanged'));
  const busy=identities.filter(r=>r.status==='BUSY'),blocking=identities.filter(r=>!['HEALTHY','RECOVERED','BUSY'].includes(r.status));
  return {environment:target,identities,finalized,blocking,busy,processCleanup,ok:!processCleanup.unproven&&blocking.length===0&&busy.length===0&&finalized.every(r=>r.status==='READY')};
}

module.exports = { storefrontMaintenance, MARKET_SLOTS, PACKAGE_SCRIPTS, PUBLISH_SCRIPTS, sessionBundlePath, fileHash, identityEnv, runNodeScript, verifyIdentity, recoverIdentity, resumeIdentity, packageAndPublishMarket, runKeepAliveCycle, readCheckpoint, saveCheckpoint, limitConcurrency };
