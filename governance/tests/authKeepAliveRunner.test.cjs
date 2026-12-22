const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verifyIdentity, recoverIdentity, packageAndPublishMarket, runKeepAliveCycle, identityEnv } = require('../../utils/authKeepAliveRunner.cjs');
const quiet = () => {};

test('PE and CL finalize and release while MX and CO SECOND wait for the operator',async()=>{
  const s=cycleFixture();let release;const gate=new Promise(resolve=>{release=resolve;});
  s.deps.verify=async identity=>({...identity,status:identity.slot==='second'&&['mx','co'].includes(identity.market)?'NEEDS_REFRESH':'HEALTHY'});
  s.deps.recover=async identity=>{s.calls.push(`refresh:${identity.market}:${identity.slot}`);await gate;return{...identity,status:'RECOVERED'};};
  const running=runKeepAliveCycle({},s.deps);
  try{
    for(let tick=0;tick<30&&!s.calls.includes('refresh:co:second');tick++)await new Promise(resolve=>setImmediate(resolve));
    for(const market of ['pe','cl']){assert.ok(s.calls.includes('finalize:'+market));assert.ok(s.calls.includes('release:'+market));}
    assert.ok(!s.calls.includes('release:mx'));assert.ok(!s.calls.includes('release:co'));
  }finally{release();}
  assert.equal((await running).ok,true);
  for(const market of ['pe','cl'])assert.equal(s.calls.filter(c=>c==='release:'+market).length,1);
});

test('a recovered CO FIRST and healthy SECOND release CO during a slow MX login',async()=>{
  const s=cycleFixture();
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  s.deps.verify=async identity=>({...identity,status:identity.slot==='primary'?'NEEDS_REFRESH':'HEALTHY'});
  s.deps.recover=async identity=>{
    if(identity.market==='mx')await gate;
    return {...identity,status:'RECOVERED'};
  };
  const running=runKeepAliveCycle({markets:['co','mx']},s.deps);
  try {
    for(let tick=0;tick<50&&!s.calls.includes('release:co');tick++)await new Promise(resolve=>setImmediate(resolve));
    assert.ok(s.calls.includes('finalize:co'));
    assert.ok(s.calls.includes('release:co'));
    assert.ok(!s.calls.includes('release:mx'));
  } finally {release();}
  assert.equal((await running).ok,true);
  assert.equal(s.calls.filter(c=>c==='release:co').length,1);
});

test('startup opens all four FIRST recoveries before any SECOND verification or human wait',async()=>{
  const s=cycleFixture();let release;const gate=new Promise(resolve=>{release=resolve;});
  s.deps.verify=async identity=>{s.calls.push(`verify:${identity.market}:${identity.slot}`);return{...identity,status:identity.slot==='primary'?'NEEDS_REFRESH':'HEALTHY'};};
  s.deps.recover=async identity=>{s.calls.push(`refresh:${identity.market}:${identity.slot}`);await gate;return{...identity,status:'RECOVERED'};};
  const running=runKeepAliveCycle({},s.deps);
  try{
    for(let tick=0;tick<30&&!s.calls.includes('refresh:cl:primary');tick++)await new Promise(resolve=>setImmediate(resolve));
    assert.equal(s.calls.filter(c=>c.startsWith('refresh:')&&c.endsWith(':primary')).length,4);
    assert.ok(!s.calls.some(c=>c.startsWith('verify:')&&c.endsWith(':second')));
  }finally{release();}
  assert.equal((await running).ok,true);
});
test('a failed FIRST with a retained browser defers only its own SECOND recovery', async () => {
  const s = cycleFixture('NEEDS_REFRESH');
  s.deps.recover = async identity => { s.calls.push(`refresh:${identity.market}:${identity.slot}`); return {...identity, status: identity.market === 'mx' ? 'FAILED' : 'RECOVERED'}; };
  s.deps.captureBrowser = async ({market,slot}) => market === 'mx' && slot === 'primary' ? {fingerprint:'fixture-owned-first'} : null;
  const result = await runKeepAliveCycle({}, s.deps);
  assert.equal(result.identities.filter(i => i.slot === 'second' && i.status === 'WAITING_PRIMARY').length, 1);
  assert.ok(!s.calls.includes('refresh:mx:second'));
  assert.ok(s.calls.includes('refresh:co:second'));
  assert.equal(s.saved.get('mx').pendingClose.primary, 'fixture-owned-first');
  assert.equal(result.finalized.filter(r => r.status === 'READY').length, 3);
});
test('PE FIRST human verification cannot defer CO SECOND with a healthy CO FIRST',async()=>{
  const s=cycleFixture();
  s.deps.verify=async identity=>({...identity,status:identity.market==='pe'||identity.market==='co'&&identity.slot==='second'?'NEEDS_REFRESH':'HEALTHY'});
  s.deps.recover=async identity=>{s.calls.push(`refresh:${identity.market}:${identity.slot}`);return{...identity,status:identity.market==='pe'?'HUMAN_REQUIRED':'RECOVERED'};};
  const result=await runKeepAliveCycle({},s.deps);
  assert.equal(result.identities.find(i=>i.market==='pe').status,'HUMAN_REQUIRED');
  assert.equal(result.identities.find(i=>i.market==='co'&&i.slot==='second').status,'RECOVERED');
  assert.ok(s.calls.includes('refresh:co:second'));
  assert.equal(result.finalized.find(i=>i.market==='co').status,'READY');
});
test('verified FIRST closes before its SECOND human wait without publishing an incomplete bundle',async()=>{
  const s=cycleFixture();let visible=true,release;
  const waiting=new Promise(resolve=>{release=resolve;});
  s.deps.verify=async identity=>({...identity,status:identity.market==='co'&&identity.slot==='second'?'NEEDS_REFRESH':'HEALTHY'});
  s.deps.captureBrowser=async({market,slot})=>market==='co'&&slot==='primary'&&visible?{fingerprint:'owned-co-first',closeVerified:async()=>{visible=false;s.calls.push('close:co:first');},dispose:async()=>{}}:null;
  s.deps.recover=async identity=>{s.calls.push(`refresh:${identity.market}:${identity.slot}`);assert.equal(visible,false);await waiting;return{...identity,status:'HUMAN_REQUIRED'};};
  const running=runKeepAliveCycle({},s.deps);
  try{for(let n=0;n<50&&!s.calls.includes('refresh:co:second');n++)await new Promise(resolve=>setImmediate(resolve));assert.equal(visible,false);assert.ok(!s.calls.includes('finalize:co'));}
  finally{release();}
  const result=await running;assert.equal(result.identities.find(i=>i.market==='co'&&i.slot==='second').status,'HUMAN_REQUIRED');assert.equal(result.finalized.find(i=>i.market==='co').status,'SKIPPED');assert.equal(s.saved.get('co').pendingClose.primary,undefined);
});
const id = { market: 'mx', environment: 'S2', slot: 'primary', env: {} };
function cycleFixture(status = 'HEALTHY') {
  const calls = [], saved = new Map();
  const deps = {
    acquireMarket(market) { calls.push('lease:' + market); const release = () => calls.push('release:' + market); release.env = {}; return release; },
    hash: () => 'before', readState: market => saved.get(market) || {}, saveState: (market, env, state) => saved.set(market, state), log: quiet,
    verify: async identity => { calls.push(`verify:${identity.market}:${identity.slot}`); return { ...identity, env: undefined, status }; },
    recover: async identity => { calls.push(`refresh:${identity.market}:${identity.slot}`); return { ...identity, env: undefined, status: 'RECOVERED' }; },
    resume: async identity => { calls.push(`resume:${identity.market}:${identity.slot}`); return {market:identity.market,environment:identity.environment,slot:identity.slot,status:'HUMAN_REQUIRED'}; },
    captureBrowser: async()=>null,
    finalize: async ({ market }) => { calls.push('finalize:' + market); return { market, status: 'READY', published: false }; },
  };
  return { calls, deps, saved };
}
test('missed interval checks never initiate login, consume security retries or resume human prompts', async () => {
  const s = cycleFixture('NEEDS_REFRESH');
  const denial = {reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',at:'2026-01-01T00:00:00Z'};
  s.saved.set('pe',{securityBlocks:{primary:denial}});
  s.saved.set('co',{human:{second:true}});
  const result = await runKeepAliveCycle({verifyOnly:true},s.deps);
  assert.equal(result.ok,false);
  assert.equal(s.calls.filter(c=>c.startsWith('verify:')).length,8);
  assert.equal(s.calls.filter(c=>c.startsWith('release:')).length,4);
  assert.ok(!s.calls.some(c=>/^(refresh|resume|finalize):/.test(c)));
  assert.deepEqual(s.saved.get('pe').securityBlocks.primary,denial);
  assert.equal(s.saved.get('co').human.second,true);
});
test('all eight HEALTHY identities verify in parallel without login, package each market and release leases last', async () => {
  const s = cycleFixture(); const result = await runKeepAliveCycle({}, s.deps);
  assert.equal(result.ok, true); assert.equal(result.identities.length, 8); assert.equal(result.finalized.length, 4);
  assert.ok(!s.calls.some(c => c.startsWith('refresh:')));
  for (const market of ['mx','pe','co','cl']) assert.ok(s.calls.indexOf('release:' + market) > s.calls.indexOf('finalize:' + market));
  assert.ok(s.calls.includes('verify:pe:second')); assert.ok(s.calls.includes('verify:cl:second'));
});
for (const [codes, expected, attempts] of [[[0], 'HEALTHY', 1], [[20,0], 'HEALTHY',2], [[20,20],'NEEDS_REFRESH',2], [[21,21],'TRANSIENT_ERROR',2], [[20,21],'UNPROVEN',2], [[1,1],'UNPROVEN',2]]) {
  test(`strict verifies ${codes.join('/')} produce ${expected}`, async () => {
    const sequence = [...codes], calls = []; let released = false;
    const result = await verifyIdentity(id, { acquire: () => () => { released = true; }, runScript: async (script, env) => { calls.push(env); return { code: sequence.shift(), audit: {accountPages:0,statePersisted:true} }; }, log: quiet, pause: async () => {} });
    assert.equal(result.status, expected); assert.equal(calls.length, attempts); assert.equal(released, true);
    assert.equal(calls[0].MX_AUTH_AUTO_RENEW, '0'); assert.equal(calls[0].REGISTERED_AUTH_REHYDRATE, '0'); assert.equal(calls[0].JENKINS_AUTH_PUBLISH, '0');
  });
}
test('existing identity lock is BUSY and no verifier starts', async () => {
  const result = await verifyIdentity(id, { acquire() { throw new Error('refresh is already active'); }, runScript() { throw new Error('must not start'); } });
  assert.equal(result.status, 'BUSY');
});
for (const [code, expected] of [[0,'RECOVERED'],[2,'HUMAN_REQUIRED'],[1,'FAILED'],[3,'BUSY']]) test(`refresh exit ${code} produces ${expected}`, async () => {
  const result = await recoverIdentity(id, { securityGate:async()=>null, runScript: async (script, env) => { assert.equal(env.JENKINS_AUTH_PUBLISH, '0'); assert.equal(env.AUTH_KEEPALIVE, undefined); return { code }; }, log: quiet });
  assert.equal(result.status, expected);
});
for (const gate of ['CAPTCHA','MFA']) test('operator sees a single safe prompt for '+gate,async()=>{
  const output=[],events=[];
  await recoverIdentity(id,{securityGate:async()=>null,log:line=>output.push(line),onEvent:event=>events.push(event),
    runScript:async(script,env,{stdout})=>{
      stdout('HUMAN_REQUIRED '+gate+' private-canary');
      stdout('CAPTCHA/MFA requires human completion');
      return {code:2};
    }});
  assert.equal(output.filter(line=>line.includes('FIRST')&&line.includes(gate)).length,1);
  assert.equal(events.filter(event=>event.status==='HUMAN_REQUIRED').length,1);
  assert.ok(!output.join('').includes('private-canary'));
});
test('two positive invalid checks trigger only the affected identity refresh', async () => {
  const s = cycleFixture(); s.deps.verify = async identity => ({ ...identity, status: identity.market === 'co' && identity.slot === 'second' ? 'NEEDS_REFRESH' : 'HEALTHY' });
  const result = await runKeepAliveCycle({}, s.deps);
  assert.equal(result.ok, true); assert.deepEqual(s.calls.filter(c => c.startsWith('refresh:')), ['refresh:co:second']);
});
for (const status of ['HUMAN_REQUIRED','FAILED','BUSY']) test(`${status} recovery blocks only its market`, async () => {
  const s = cycleFixture(); s.deps.verify = async identity => ({ ...identity, status: identity.market === 'mx' ? 'NEEDS_REFRESH' : 'HEALTHY' });
  s.deps.recover = async identity => ({ ...identity, status });
  const result = await runKeepAliveCycle({}, s.deps);
  assert.equal(result.ok, false); assert.equal(result.finalized.filter(r => r.status === 'READY').length, 3);
});
test('pending human verification is not restarted by the next scheduled cycle', async () => {
  const s = cycleFixture('NEEDS_REFRESH'); s.deps.readState = () => ({ human: { primary: true, second: true } });
  const result = await runKeepAliveCycle({}, s.deps);
  assert.ok(result.identities.filter(r=>r.slot==='primary').every(r => r.status === 'HUMAN_REQUIRED'));
  assert.ok(result.identities.filter(r=>r.slot==='second').every(r => r.status === 'WAITING_PRIMARY'));
  assert.ok(!s.calls.some(c => c.startsWith('refresh:')));assert.ok(!s.calls.some(c=>c.includes('resume:')&&c.endsWith(':second')));
});
test('healthy verification clears a previous human gate without login', async () => {
  const s = cycleFixture(); s.deps.readState = () => ({ human: { primary: true, second: true } }); await runKeepAliveCycle({}, s.deps);
  assert.deepEqual(s.saved.get('mx').human, {});
});
test('one thrown verification or finalization does not cancel sibling markets', async () => {
  const s = cycleFixture(); s.deps.verify = async identity => { if (identity.market === 'pe') throw new Error('fixture-only'); return { ...identity, status: 'HEALTHY' }; };
  const result = await runKeepAliveCycle({}, s.deps); assert.equal(result.ok, false); assert.equal(result.finalized.filter(r => r.status === 'READY').length, 3);
});
test('market BUSY is not reported as READY and never verifies its profiles', async () => {
  const s = cycleFixture(); const acquire = s.deps.acquireMarket;
  s.deps.acquireMarket = market => { if (market === 'mx') throw Object.assign(new Error('busy'), {code:'AUTH_BUSY'}); return acquire(market); };
  const result = await runKeepAliveCycle({}, s.deps);
  assert.equal(result.ok, false); assert.equal(result.busy.length, 2); assert.ok(!s.calls.includes('verify:mx:primary')); assert.equal(result.finalized.filter(r => r.status === 'READY').length, 3);
});
for (const market of ['mx','pe','co','cl']) for (const environment of ['S1','S2']) test(`${market} ${environment} SECOND stays isolated`, () => {
  const env = identityEnv(market, environment, 'second', { MX_AUTH_SLOT: 'primary', [`${market.toUpperCase()}_AUTH_AUTO_RENEW`]:'1' });
  assert.equal(env[`${market.toUpperCase()}_AUTH_SLOT`], 'second'); assert.equal(env[`${market.toUpperCase()}_AUTH_AUTO_RENEW`], '0');
  if (market === 'co') assert.equal(env.MX_AUTH_SLOT, undefined);
});
test('unknown account slots are rejected', () => assert.throws(() => identityEnv('pe', 'S2', 'other')));
function finalFixture({ same = true, packageCode = 0, publishCode = 0 } = {}) {
  const calls = [], saves = [];
  return { calls, saves, options: { market:'mx', environment:'S2', publish:true, env:{}, state:{publishedContentHash:same?'content':'old'}, beforeHash:'file-before' },
    deps: { securityGate:async()=>null, runScript: async script => { calls.push(script); return {code:script.includes('package')?packageCode:publishCode}; }, hash:()=> 'file-after', contentHash:()=> 'content', save:(...args)=>saves.push(args), log:quiet } };
}
test('identical session hash never republishes despite bookkeeping/file hash differences', async () => {
  const s=finalFixture(); const r=await packageAndPublishMarket(s.options,s.deps); assert.equal(r.status,'READY'); assert.equal(r.published,false); assert.equal(s.calls.length,1); assert.equal(s.saves.length,0);
});
test('changed session publishes once and checkpoints only after success', async () => {
  const s=finalFixture({same:false}); const r=await packageAndPublishMarket(s.options,s.deps); assert.equal(r.published,true); assert.equal(s.calls.length,2); assert.equal(s.saves[0][2].publishedContentHash,'content');
});
test('package failure cannot publish', async () => { const s=finalFixture({same:false,packageCode:1}); const r=await packageAndPublishMarket(s.options,s.deps); assert.equal(r.status,'PACKAGE_FAILED'); assert.equal(s.calls.length,1); });
test('failed publication is retried next cycle even when the local bundle no longer changes', async () => {
  const s=finalFixture({same:false,publishCode:1}); const first=await packageAndPublishMarket(s.options,s.deps); assert.equal(first.status,'PUBLISH_FAILED'); assert.equal(s.saves.length,0);
  s.deps.runScript=async script=>{s.calls.push(script);return {code:0};}; s.options.beforeHash='file-after'; const next=await packageAndPublishMarket(s.options,s.deps); assert.equal(next.changed,false); assert.equal(next.published,true);
});
test('package performed inside refresh cannot hide pending publication', async () => { const s=finalFixture({same:false}); s.options.beforeHash='file-after'; const r=await packageAndPublishMarket(s.options,s.deps); assert.equal(r.changed,false); assert.equal(r.published,true); });
test('disabled publishing does not acknowledge the bundle as sent', async () => { const s=finalFixture({same:false}); s.options.publish=false; const r=await packageAndPublishMarket(s.options,s.deps); assert.equal(r.published,false); assert.equal(s.saves.length,0); });

test('explicit CL/PE scope never verifies, recovers, packages or leases MX/CO', async () => {
  const s=cycleFixture();const result=await runKeepAliveCycle({markets:['cl','pe']},s.deps);
  assert.equal(result.ok,true);assert.deepEqual(result.identities.map(r=>r.market+':'+r.slot).sort(),['cl:primary','cl:second','pe:primary','pe:second']);
  assert.ok(s.calls.every(c=>!/:mx(?::|$)|:co(?::|$)/.test(c)));
});
for(const audit of [undefined,{accountPages:1,statePersisted:true},{accountPages:0,statePersisted:false}])test('zero exit without strict audit cannot masquerade as HEALTHY '+JSON.stringify(audit),async()=>{const result=await verifyIdentity(id,{acquire:()=>()=>{},runScript:async()=>({code:0,audit}),pause:async()=>{},log:quiet});assert.equal(result.status,'UNPROVEN');});
test('parallelism is bounded while queued operations are preserved after errors',async()=>{const {limitConcurrency}=require('../../utils/authKeepAliveRunner.cjs');const lane=limitConcurrency(2);let active=0,peak=0,finished=0;const results=await Promise.allSettled(Array.from({length:6},(_,i)=>lane(async()=>{active++;peak=Math.max(peak,active);try{await new Promise(r=>setTimeout(r,5));if(i===1)throw Error('fixture');finished++;}finally{active--;}})));assert.equal(peak,2);assert.equal(finished,5);assert.equal(results.filter(r=>r.status==='rejected').length,1);});
test('all FIRST recoveries finish before any SECOND login begins',async()=>{const s=cycleFixture('NEEDS_REFRESH');let primary=0;s.deps.recover=async identity=>{if(identity.slot==='second')assert.equal(primary,4);else primary++;return {...identity,status:'RECOVERED'};};const result=await runKeepAliveCycle({},s.deps);assert.equal(result.ok,true);});
test('pending FIRST human gate defers SECOND login windows',async()=>{const s=cycleFixture('NEEDS_REFRESH');s.deps.recover=async identity=>{assert.equal(identity.slot,'primary');return {...identity,status:'HUMAN_REQUIRED'};};const result=await runKeepAliveCycle({},s.deps);assert.equal(result.identities.filter(r=>r.status==='WAITING_PRIMARY').length,4);});
for(const market of ['mx','pe','co','cl'])for(const environment of ['S1','S2'])test(`${market} ${environment} human wait retains ten minutes for password continuation after CAPTCHA`,async()=>{await recoverIdentity({market,environment,slot:'primary',env:{}},{securityGate:async()=>null,runScript:async(_script,env,options)=>{assert.equal(env[market.toUpperCase()+'_AUTH_INTERACTIVE_TIMEOUT_MS'],'600000');assert.equal(options.timeoutMs,900000);return{code:2,handoff:{passwordAttempted:false,emailPhase:'CHALLENGE'}};},log(){}});});

test('completed child handoff audit is persisted before another market finishes its human wait',async()=>{const s=cycleFixture('NEEDS_REFRESH');let finish;const waiting=new Promise(resolve=>finish=resolve);s.deps.recover=async(identity,{onEvent})=>{onEvent({market:identity.market,slot:identity.slot,status:'HUMAN_REQUIRED'});if(identity.market==='cl')await waiting;return {...identity,env:undefined,status:'FAILED',humanPending:true,passwordAttempted:false,emailPhase:'CHALLENGE'};};const running=runKeepAliveCycle({markets:['pe','cl']},s.deps);try{await new Promise(resolve=>setImmediate(resolve));assert.equal(s.saved.get('pe').handoff.primary.passwordAttempted,false);assert.equal(s.saved.get('pe').handoff.primary.emailPhase,'CHALLENGE');}finally{finish();await running;}});

test('refresh failure preserves an allowlisted timeout reason without raw provider text',async()=>{const result=await recoverIdentity({market:'co',environment:'S2',slot:'primary',env:{}},{securityGate:async()=>null,runScript:async()=>({code:1,diagnostic:'TimeoutError',private:'synthetic-secret'}),log(){}});assert.equal(result.status,'FAILED');assert.equal(result.reason,'VERIFICATION_TIMEOUT');assert.ok(!JSON.stringify(result).includes('synthetic-secret'));});

test('a transient verifier cannot strand a positively ended retained browser across cycles',async()=>{const s=cycleFixture();s.saved.set('cl',{human:{primary:true},handoff:{primary:{passwordAttempted:true}},pendingClose:{primary:'old'}});let terminal=true;const good=s.deps.verify;s.deps.verify=async identity=>identity.market==='cl'?{...identity,status:'TRANSIENT_ERROR',reason:'NETWORK_ERROR'}:good(identity);s.deps.captureBrowser=async identity=>identity.market==='cl'?{fingerprint:'old',closeRejected:async()=>{const ended=terminal;terminal=false;return ended;},dispose:async()=>{}}:null;s.deps.recover=async()=>assert.fail('network outage must not cause login');await runKeepAliveCycle({},s.deps);assert.equal(terminal,false);assert.equal(s.saved.get('cl').human.primary,undefined);assert.equal(s.saved.get('cl').pendingClose.primary,undefined);assert.ok(!s.calls.some(c=>c.startsWith('refresh:')));});

test('overnight lifecycle recovers after an expired handoff without treating network loss as login permission',async()=>{
 const s=cycleFixture();let phase='SIGNED_OUT',window='CLOSED',clock=0,logins=0,publishes=0;
 s.deps.now=()=>clock;s.deps.verify=async identity=>({...identity,status:phase==='NETWORK'?'TRANSIENT_ERROR':phase==='HEALTHY'?'HEALTHY':'NEEDS_REFRESH',reason:phase==='NETWORK'?'NETWORK_ERROR':undefined});
 s.deps.captureBrowser=async()=>window==='CLOSED'?null:{fingerprint:'owned-window',closeRejected:async()=>{if(window!=='TERMINAL')return false;window='CLOSED';return true;},closeVerified:async()=>{assert.equal(phase,'HEALTHY');window='CLOSED';},dispose:async()=>{}};
 s.deps.recover=async(identity,{onEvent})=>{logins++;window='CHALLENGE';onEvent({...identity,status:'HUMAN_REQUIRED'});return{...identity,status:'HUMAN_REQUIRED',humanPending:true,passwordAttempted:false,emailPhase:'CHALLENGE'};};
 s.deps.finalize=async({market})=>{publishes++;return{market,status:'READY',published:true};};
 await runKeepAliveCycle({markets:['cl']},s.deps);assert.equal(logins,1);assert.equal(window,'CHALLENGE');
 clock+=16*60*60*1000;phase='NETWORK';window='TERMINAL';await runKeepAliveCycle({markets:['cl']},s.deps);assert.equal(window,'CLOSED');assert.equal(logins,1);assert.equal(publishes,0);assert.equal(s.saved.get('cl').human.primary,undefined);
 clock+=900000;phase='SIGNED_OUT';await runKeepAliveCycle({markets:['cl']},s.deps);assert.equal(logins,2);assert.equal(window,'CHALLENGE');
 clock+=900000;phase='HEALTHY';const completed=await runKeepAliveCycle({markets:['cl']},s.deps);assert.equal(completed.ok,true);assert.equal(logins,2);assert.equal(publishes,1);assert.equal(window,'CLOSED');assert.equal(s.saved.get('cl').human.primary,undefined);assert.equal(s.calls.filter(c=>c==='release:cl').length,4);
});

test('closed security denial remains blocked across cycles and cannot restart login',async()=>{const s=cycleFixture('NEEDS_REFRESH');s.saved.set('pe',{human:{primary:true}});let visible=true;s.deps.captureBrowser=async id=>id.market==='pe'?{closeSecurityBlocked:async persist=>{if(!visible)return false;await persist();visible=false;return true;},dispose:async()=>{}}:null;s.deps.recover=async id=>{if(id.market==='pe')assert.fail('closed denial must not restart login');return{...id,status:'RECOVERED'};};for(let cycle=0;cycle<2;cycle++){const result=await runKeepAliveCycle({markets:['pe']},s.deps);assert.equal(result.identities[0].reason,'SAMSUNG_ACCOUNT_SECURITY_BLOCKED');assert.equal(visible,false);assert.equal(s.saved.get('pe').securityBlocks.primary.reason,'SAMSUNG_ACCOUNT_SECURITY_BLOCKED');}});

test('closed security gate does not prevent independent SECOND recovery',async()=>{const s=cycleFixture('NEEDS_REFRESH');s.saved.set('pe',{securityBlocks:{primary:{reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED'}}});s.deps.captureBrowser=async()=>null;s.deps.recover=async id=>{assert.notEqual(id.market+':'+id.slot,'pe:primary');return{...id,status:'RECOVERED'};};const result=await runKeepAliveCycle({markets:['mx','pe','co']},s.deps);assert.ok(result.identities.filter(i=>i.slot==='second').every(i=>i.status==='RECOVERED'));assert.equal(s.saved.get('pe').human.primary,undefined);});

test('explicit reviewed recovery rechecks an old security denial once and can recover without scheduled replay',async()=>{const s=cycleFixture();s.deps.verify=async id=>({...id,status:id.slot==='primary'?'NEEDS_REFRESH':'HEALTHY'});s.saved.set('pe',{securityBlocks:{primary:{reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',at:'2026-11-01T00:00:00Z'}}});let attempts=0;s.deps.captureBrowser=async()=>null;s.deps.recover=async id=>{attempts++;return{...id,status:'RECOVERED'};};const result=await runKeepAliveCycle({markets:['pe'],retrySecurityBlocked:true},s.deps);assert.equal(result.identities[0].status,'RECOVERED');assert.equal(attempts,1);assert.equal(s.saved.get('pe').securityReview.primary,undefined);assert.equal(s.saved.get('pe').securityBlocks.primary,undefined);});

test('automatic Base security recovery waits one hour and is not repeated after a second denial',async()=>{const s=cycleFixture();s.deps.verify=async id=>({...id,status:id.slot==='primary'?'NEEDS_REFRESH':'HEALTHY'});const clock=Date.parse('2026-11-09T12:00:00Z');s.deps.now=()=>clock;s.saved.set('pe',{securityBlocks:{primary:{reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',at:new Date(clock-7200000).toISOString()}}});s.deps.captureBrowser=async()=>null;let attempts=0;s.deps.recover=async id=>{attempts++;s.saved.get('pe').securityBlocks.primary={reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',at:new Date(clock).toISOString()};return{...id,status:'HUMAN_REQUIRED',reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',humanPending:false};};await runKeepAliveCycle({markets:['pe']},s.deps);assert.equal(attempts,1);await runKeepAliveCycle({markets:['pe']},s.deps);assert.equal(attempts,1);assert.ok(s.saved.get('pe').securityReview.primary.automaticAttemptedAt);});

test('child-recorded provider denial survives parent checkpoint finalization',async()=>{const s=cycleFixture();s.deps.verify=async id=>({...id,status:id.slot==='primary'?'NEEDS_REFRESH':'HEALTHY'});let attempts=0;s.deps.captureBrowser=async()=>null;s.deps.recover=async id=>{attempts++;s.saved.set(id.market,{...s.saved.get(id.market),securityBlocks:{[id.slot]:{reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',at:new Date().toISOString()}}});return{...id,status:'HUMAN_REQUIRED',reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED',humanPending:true};};await runKeepAliveCycle({markets:['pe']},s.deps);assert.equal(s.saved.get('pe').securityBlocks.primary.reason,'SAMSUNG_ACCOUNT_SECURITY_BLOCKED');assert.equal(s.saved.get('pe').human.primary,undefined);await runKeepAliveCycle({markets:['pe']},s.deps);assert.equal(attempts,1);});

for(const [codes,expected] of [[[22,20,20],'NEEDS_REFRESH'],[[21,20,20],'NEEDS_REFRESH'],[[22,20,0],'HEALTHY'],[[21,20,21],'UNPROVEN'],[[22,20,22],'UNPROVEN']])test('startup inconclusive then signed-out gets one bounded confirmation '+codes.join(','),async()=>{let n=0;const result=await verifyIdentity(id,{acquire:()=>()=>{},runScript:async()=>{const code=codes[n++];return{code,diagnostic:code===20?"SIGNED_OUT":undefined,audit:code===0?{accountPages:0,statePersisted:true}:undefined};},pause:async()=>{},log:quiet});assert.equal(result.status,expected);assert.equal(n,3);if(expected==='NEEDS_REFRESH'){assert.deepEqual(result.verifyCodes.slice(-2),[20,20]);assert.equal(result.reason,'SIGNED_OUT');}});

for(const status of ['PACKAGE_FAILED','PUBLISH_FAILED'])test('healthy retained Base browser closes before '+status,async()=>{const s=cycleFixture();let visible=true;s.deps.captureBrowser=async({market})=>market==='pe'&&visible?{fingerprint:'verified-pe',closeVerified:async()=>{visible=false;s.calls.push('close');},dispose:async()=>{}}:null;s.deps.finalize=async({market})=>{if(market==='pe'){assert.equal(visible,false);return{market,status,published:false};}return{market,status:'READY'};};const r=await runKeepAliveCycle({},s.deps);assert.equal(visible,false);assert.equal(r.finalized.find(x=>x.market==='pe').status,status);assert.equal(s.saved.get('pe').pendingClose.primary,undefined);});

test('healthy PE and CL close/publish/release while another FIRST awaits human verification',async()=>{const s=cycleFixture();let release;const gate=new Promise(r=>{release=r;});s.deps.verify=async identity=>({...identity,status:identity.market==='mx'&&identity.slot==='primary'?'NEEDS_REFRESH':'HEALTHY'});s.deps.recover=async identity=>{await gate;return{...identity,status:'RECOVERED'};};const running=runKeepAliveCycle({},s.deps);try{for(let i=0;i<50&&!s.calls.includes('release:cl');i++)await new Promise(r=>setImmediate(r));for(const m of ['pe','cl']){assert.ok(s.calls.includes('finalize:'+m));assert.ok(s.calls.includes('release:'+m));}assert.ok(!s.calls.includes('release:mx'));}finally{release();}assert.equal((await running).ok,true);for(const m of ['pe','cl'])assert.equal(s.calls.filter(x=>x==='finalize:'+m).length,1);});

test('a PE disposal failure preserves proven session health and cannot abort other markets',async()=>{const s=cycleFixture();s.deps.captureBrowser=async({market})=>market==='pe'?{fingerprint:'owned-pe',closeVerified:async()=>{},dispose:async()=>{throw Error('fixture cleanup');}}:null;const r=await runKeepAliveCycle({},s.deps);assert.equal(r.identities.filter(x=>x.status==='HEALTHY').length,8);assert.equal(r.finalized.find(x=>x.market==='pe').status,'BROWSER_CLOSE_FAILED');assert.equal(r.finalized.filter(x=>x.status==='READY').length,3);assert.equal(r.ok,false);});

test('a CL FIRST challenge does not hold an independently verified MX pair or start a CO SECOND login', async () => {
  const s = cycleFixture();
  let resume;
  const challenge = new Promise(resolve => { resume = resolve; });
  const checked = [];
  s.deps.verify = async identity => {
    checked.push(identity.market + ':' + identity.slot);
    const needs = identity.market === 'cl' || (identity.market === 'co' && identity.slot === 'second');
    return {...identity, status:needs ? 'NEEDS_REFRESH' : 'HEALTHY'};
  };
  s.deps.recover = async identity => {
    s.calls.push('login:' + identity.market);
    if (identity.market === 'cl') await challenge;
    return {...identity, status:'RECOVERED'};
  };
  const cycle = runKeepAliveCycle({}, s.deps);
  try {
    for (let i=0; i<50 && !s.calls.includes('release:mx'); i++) await new Promise(resolve=>setImmediate(resolve));
    assert.ok(s.calls.includes('login:cl'));
    assert.ok(s.calls.includes('finalize:mx'));
    assert.ok(s.calls.includes('release:mx'));
    assert.ok(!s.calls.includes('login:co'));
    assert.ok(!s.calls.includes('release:co'));
    assert.ok(!s.calls.includes('finalize:co'));
  } finally { resume(); }
  assert.equal((await cycle).ok,true);
  assert.equal(checked.length,8);
  assert.equal(new Set(checked).size,8);
  for (const market of ['co','mx']) {
    for (const action of ['finalize','release']) assert.equal(s.calls.filter(v=>v===action+':'+market).length,1);
  }
});

for (const deferred of [true, false]) {
  test('CO SECOND ' + (deferred ? 'deferred' : 'recovered') + ' releases independently of MX QR', async () => {
    const s = cycleFixture();
    let scan;
    const qr = new Promise(resolve => { scan = resolve; });
    s.deps.verify = async identity => ({
      ...identity,
      status: identity.slot === 'second' || (deferred && identity.market === 'co') ? 'NEEDS_REFRESH' : 'HEALTHY',
    });
    s.deps.recover = async identity => {
      s.calls.push('login:' + identity.market + ':' + identity.slot);
      if (identity.market === 'mx') await qr;
      return identity.slot === 'primary' ? { ...identity, status:'FAILED', humanPending:true }
        : { ...identity, status:'RECOVERED' };
    };
    const running = runKeepAliveCycle({markets:['mx','co']}, s.deps);
    try {
      for (let i=0; i<50 && !s.calls.includes('release:co'); i++) await new Promise(resolve=>setImmediate(resolve));
      assert.ok(s.calls.includes('login:mx:second'));
      assert.ok(!s.calls.includes('release:mx'));
      assert.equal(s.calls.includes('login:co:second'), !deferred);
      assert.equal(s.calls.includes('finalize:co'), !deferred);
      assert.ok(s.calls.includes('release:co'));
    } finally { scan(); }
    const result = await running;
    assert.equal(result.ok, !deferred);
    assert.equal(result.identities.find(i=>i.market==='co' && i.slot==='second').status,
      deferred ? 'WAITING_PRIMARY' : 'RECOVERED');
    for (const market of ['co','mx']) assert.equal(s.calls.filter(v=>v==='release:'+market).length, 1);
  });
}
test('a pending PE verification does not hold healthy CL or CO or publish a partial pair', async () => {
  const s=cycleFixture();
  let resume;
  const gate=new Promise(resolve=>{resume=resolve;});
  s.deps.verify=async identity=>{
    if(identity.market==='pe') await gate;
    s.calls.push('verified:'+identity.market+':'+identity.slot);
    return {...identity,status:'HEALTHY'};
  };
  const running=runKeepAliveCycle({markets:['pe','cl','co']},s.deps);
  try {
    for(let n=0;n<50&&!s.calls.includes('release:co');n++) await new Promise(r=>setImmediate(r));
    assert.ok(s.calls.includes('release:cl'));
    assert.ok(s.calls.includes('release:co'));
    assert.ok(!s.calls.includes('release:pe'));
    assert.ok(s.calls.indexOf('verified:co:second')>=0);
    assert.ok(s.calls.indexOf('verified:co:second')<s.calls.indexOf('finalize:co'));
  } finally {resume();}
  assert.equal((await running).ok,true);
});

test('only the exact SAP maintenance response suppresses S2 checks', async () => {
  const { storefrontMaintenance } = require('../../utils/authKeepAliveRunner.cjs');
  const body = '<title>SAP Commerce Cloud - Maintenance</title>';
  for (const [status,text,expected] of [[503,body,true],[503,'unavailable',false],[200,body,false],[403,body,false]]) {
    const actual = await storefrontMaintenance('mx','S2',async (url,options) => {
      assert.equal(new URL(url).pathname, '/tokocommercewebservices/v2/mx/currentConfig');
      assert.equal(options.redirect,'manual');
      return new Response(text,{status});
    });
    assert.equal(actual,expected);
  }
  assert.equal(await storefrontMaintenance('mx','S1',()=>assert.fail()),false);
});

test('S2 maintenance avoids both MX leases, login and publish, but other markets still verify', async () => {
  const s=cycleFixture();
  s.deps.maintenance=async market=>{ if(market==='co') throw Error('offline'); return market==='mx'; };
  const result=await runKeepAliveCycle({},s.deps);
  assert.equal(result.ok,false);
  assert.equal(result.blocking.length,2);
  for(const identity of result.blocking) {
    assert.equal(identity.market,'mx');
    assert.equal(identity.status,'TRANSIENT_ERROR');
    assert.equal(identity.reason,'STOREFRONT_MAINTENANCE');
    assert.equal(identity.attempts,0);
  }
  assert.equal(s.calls.some(x=>x.includes(':mx')),false);
  assert.equal(s.saved.has('mx'),false);
  for(const market of ['pe','cl','co']) assert.ok(s.calls.includes('finalize:'+market));
});

for (const status of ['TRANSIENT_ERROR', 'HEALTHY']) {
  test('CO FIRST denial and ' + status + ' SECOND release before unrelated CL CAPTCHA', async () => {
    const s = cycleFixture();
    const denial = { reason: 'SAMSUNG_ACCOUNT_SECURITY_BLOCKED', at: new Date().toISOString() };
    s.saved.set('co', { securityBlocks: { primary: denial } });
    let resume;
    const gate = new Promise(resolve => { resume = resolve; });
    s.deps.verify = async identity => {
      s.calls.push('verify:' + identity.market + ':' + identity.slot);
      return { ...identity, status: identity.slot === 'second' ? status : 'NEEDS_REFRESH' };
    };
    s.deps.recover = async identity => {
      s.calls.push('login:' + identity.market + ':' + identity.slot);
      if (identity.market === 'cl') await gate;
      return { ...identity, status: 'HUMAN_REQUIRED' };
    };
    const running = runKeepAliveCycle({ markets: ['co', 'cl'] }, s.deps);
    try {
      for (let i = 0; i < 50 && !s.calls.includes('release:co'); i++) await new Promise(resolve => setImmediate(resolve));
      assert.ok(s.calls.includes('login:cl:primary'));
      assert.ok(!s.calls.includes('release:cl'));
      assert.ok(s.calls.includes('release:co'));
    } finally { resume(); }
    const result = await running;
    assert.equal(result.ok, false);
    assert.equal(s.calls.filter(action => action === 'verify:co:second').length, 1);
    assert.equal(s.calls.filter(action => action === 'release:co').length, 1);
    assert.ok(!s.calls.some(action => action.startsWith('login:co:') || action === 'finalize:co'));
    assert.deepEqual(s.saved.get('co').securityBlocks.primary, denial);
  });
}
