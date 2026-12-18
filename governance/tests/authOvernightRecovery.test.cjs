const test=require('node:test'),assert=require('node:assert/strict');
const base=require('../../scripts/auth-keepalive-once.cjs'),epp=require('../../scripts/auth-epp-keepalive-once.cjs');
for (const minutes of [16,27]) test('scheduled S2 rechecks just the free, early market after '+minutes+' minutes',async()=>{
  let time=0, checks=0, calls=0, result;
  const human={market:'mx',slot:'primary',status:'HUMAN_REQUIRED'};
  const code=await base.main({argv:['--scheduled','--markets=mx,pe,cl'],env:{},configure:e=>e,
    log(){},now:()=>time,reporter:()=>({event(){},finish(r){result=r;}}),saveSummary(){},
    activity:async()=>++checks===1?{idle:true}:{idle:false,active:[],queued:['Samsung-SMB-CL']},
    cycle:async({onEvent,markets,verifyOnly})=>{
      calls++;
      if(calls===1){
        const finalized=['pe','cl'].map(market=>({market,status:'READY'}));
        for(const row of finalized)onEvent({kind:'bundle',...row});
        onEvent(human);
        time+=minutes*60000;
        return {ok:false,identities:[human],blocking:[human],busy:[],finalized};
      }
      assert.deepEqual(markets,['pe']);
      assert.equal(verifyOnly,true);
      return {ok:true,identities:[{market:'pe',status:'HEALTHY'}],blocking:[],busy:[],finalized:[{market:'pe',status:'READY'}]};
    }});
  assert.equal(calls,2);
  assert.equal(checks,2);
  assert.equal(code,2);
  assert.deepEqual(result.blocking,[human]);
  assert.equal(result.ok,false);
});
test('a missed EPP tick cannot reopen a challenge and keeps the other gate visible',async t=>{
  const start=Date.now();
  let time=start,calls=0,last;
  t.mock.method(Date,'now',()=>time);
  const code=await epp.main({argv:['--scheduled','--allow-refresh','--markets=PE,CO'],env:{},log(){},
    activity:async()=>({idle:true}),save:(_,r)=>last=r,
    cycle:async({markets,onProgress,allowRefresh})=>{
      const co={market:'CO',status:'KEEP_ALIVE_OK'};
      if(++calls===1){
        const pe={market:'PE',status:'HUMAN_REQUIRED'};
        onProgress(co);onProgress(pe);
        time+=17*60000;
        return {ok:false,identities:[co,pe]};
      }
      assert.deepEqual(markets,['CO']);
      assert.equal(allowRefresh,false);
      onProgress(co);
      return {ok:true,identities:[co]};
    }});
  assert.equal(code,2);
  assert.equal(calls,2);
  assert.equal(last.ok,false);
  assert.equal(last.identities.length,2);
});
test('a cycle spanning an overnight pause rechecks immediately once instead of waiting 15 minutes',async()=>{let time=0,calls=0,activities=0;const code=await base.main({argv:[],env:{},configure:e=>e,save:false,log(){},now:()=>time,activity:async()=>{activities++;return{idle:true};},cycle:async()=>{calls++;if(calls===1){time+=6*3600000;return{ok:false,blocking:[],busy:[],finalized:[{market:'co',status:'PACKAGE_FAILED'}]};}return{ok:true};}});assert.equal(code,0);assert.equal(calls,2);assert.equal(activities,2);});
test('resume recovery is bounded to one replay even if the second cycle is also delayed',async()=>{let time=0,calls=0;const code=await base.main({argv:[],env:{},configure:e=>e,save:false,log(){},now:()=>time,activity:async()=>({idle:true}),cycle:async()=>{calls++;time+=6*3600000;return{ok:false,blocking:[],busy:[]};}});assert.equal(code,1);assert.equal(calls,2);});
test('resume recovery respects a newly active Jenkins build',async()=>{let time=0,calls=0,checks=0;const code=await base.main({argv:[],env:{},configure:e=>e,save:false,log(){},now:()=>time,activity:async()=>({idle:++checks===1}),cycle:async()=>{calls++;time+=6*3600000;return{ok:false};}});assert.equal(code,3);assert.equal(calls,1);});
test('short ordinary failures do not cause a repeated cycle',async()=>{let calls=0;await base.main({argv:[],env:{},configure:e=>e,save:false,log(){},now:()=>0,activity:async()=>({idle:true}),cycle:async()=>{calls++;return{ok:false};}});assert.equal(calls,1);});
test('EPP progress persists healthy markets before a different human gate completes without secrets',async()=>{const writes=[];const identity={market:'MX',environment:'S2',slot:'primary',program:'pymesmx',store:'EPP',status:'KEEP_ALIVE_OK',proof:{userAccepted:true,accessAccepted:true}};const code=await epp.main({argv:[],env:{},log(){},activity:async()=>({idle:true}),save:(_file,value)=>writes.push(value),cycle:async options=>{options.onProgress({...identity,cookie:'private-sentinel'});assert.ok(writes.length>0,'progress must be durable before the cycle returns');assert.equal(writes.at(-1).state,'RUNNING');assert.equal(writes.at(-1).identities[0].proof.userAccepted,true);assert.ok(!JSON.stringify(writes).includes('private-sentinel'));return{environment:'S2',store:'EPP',identities:[identity],ok:true};}});assert.equal(code,0);assert.ok(writes.at(-1).identities[0].observedAt);});
test('EPP observed time cannot be refreshed by another market finishing later',()=>{const now=Date.now(),model=require('../../reporting/auth-operations/epp.cjs').eppView({store:'EPP',environment:'S2',generatedAt:new Date(now).toISOString(),identities:[{market:'MX',environment:'S2',slot:'primary',program:'pymesmx',status:'KEEP_ALIVE_OK',observedAt:new Date(now-3600000).toISOString(),proof:{userAccepted:true,accessAccepted:true}}]},'S2',now);const mx=model.sessions.find(row=>row.market==='mx'&&row.program==='pymesmx');assert.equal(mx.health,'STALE');assert.equal(mx.lastVerified,new Date(now-3600000).toISOString());});
