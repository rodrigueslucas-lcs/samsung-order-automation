const {test}=require('node:test');const assert=require('node:assert/strict');
const q=require('../../utils/kibanaQuery.cjs');
const options=()=>({environment:'S2',market:'CO',from:'2026-12-08T15:00:00Z',to:'2026-12-08T15:15:00Z',logId:'qa-correlation',fieldsAvailable:['@timestamp',...Object.values(q.fields)]});
const payload=(count=1)=>({isPartial:false,isRunning:false,rawResponse:{timed_out:false,_shards:{failed:0},hits:{total:count,hits:count?[{_id:'internal-id',_source:{'@timestamp':'2026-12-08T15:01:00Z',logs:{message:'SENSITIVE_RAW_MESSAGE',contextMap:{logId:'qa-correlation',siteUid:'co',httpSessionId:'NEVER_EXPORT'}}}}]:[]}}});
test('read-only query requires bounded time, explicit environment/market/correlation and observed fields',()=>{
 const plan=q.queryPlan(options());assert.equal(plan.base.index,'logs-json-*');assert.equal(plan.base.body.query.bool.filter.length,3);
 for(const patch of [{market:'XX'},{environment:'PROD'},{logId:undefined},{to:'2026-12-10T00:00:00Z'},{order:'MX261208-12345678'},{fieldsAvailable:[]},{site:'cl'},{message:'bad\nquery'}])assert.throws(()=>q.queryPlan({...options(),...patch}));
 assert.ok(JSON.stringify(q.queryPlan({...options(),message:'" OR *'}).base).includes('match_phrase'));
});
test('HTTP2 pseudoheaders cannot be forwarded to the native Node request transport',()=>{
 assert.deepEqual(q.sanitizeHeaders({':authority':'private-host',':method':'POST',host:'private-host','content-length':'3','osd-xsrf':'osd',cookie:'runtime-only'}),{'osd-xsrf':'osd',cookie:'runtime-only'});
});
test('query summaries never expose log bodies, source identifiers, or session material',()=>{
 const result=q.sanitizedProof(payload());assert.equal(result.total,1);assert.match(result.fingerprints[0],/^[a-f0-9]{64}$/);
 assert.ok(!/SENSITIVE_RAW_MESSAGE|internal-id|NEVER_EXPORT|httpSessionId/.test(JSON.stringify(result)));
 assert.deepEqual(q.observedFields(payload()),['@timestamp','logs.contextMap.logId','logs.contextMap.siteUid','logs.message']);
});
test('partial, timed-out, running, failed shard and lower-bound totals never prove absence',()=>{
 for(const mutate of [p=>p.isPartial=true,p=>p.isRunning=true,p=>p.rawResponse.timed_out=true,p=>p.rawResponse._shards.failed=1,p=>p.rawResponse.hits.total={value:100,relation:'gte'}]){const p=payload();mutate(p);assert.throws(()=>q.sanitizedProof(p));}
});
test('no baseline logs differs from absence of an exception and cannot return a business PASS',async()=>{
 let calls=0;const read=async()=>{calls++;return payload(0)};
 const result=await q.queryExecution({}, {environment:'S2'}, {}, {...options(),exception:'TargetException'}, {read});
 assert.equal(result.status,'NO_EXECUTION_LOGS');assert.equal(calls,1);assert.ok(!JSON.stringify(result).includes('PASS'));
});
test('exception absence requires real correlated baseline logs and a second scoped query',async()=>{
 const seen=[];const read=async(p,c,n,params)=>{seen.push(params);return payload(seen.length===1?1:0)};
 const result=await q.queryExecution({}, {environment:'S2'}, {}, {...options(),exception:'TargetException'}, {read});
 assert.equal(result.status,'EXCEPTION_NOT_OBSERVED');assert.equal(seen.length,2);
 assert.deepEqual(seen[1].body.query.bool.filter.slice(0,-1),seen[0].body.query.bool.filter);
 const match=await q.queryExecution({}, {environment:'S2'}, {}, {...options(),exception:'TargetException'}, {read:async()=>payload()});assert.equal(match.status,'MATCHING_EXCEPTION_OBSERVED');
 await assert.rejects(q.queryExecution({}, {environment:'S3'}, {}, options(), {read}),/ENVIRONMENT_MISMATCH/);
});
test('native request identity and index must match before accessing any runtime auth headers',async()=>{
 const config={origin:'https://approved.example'};
 const page={url:()=>config.origin+'/app/discover'};
 for(const request of [{url:()=>config.origin+'/admin',method:()=> 'POST'},{url:()=> 'https://foreign.example'+q.endpoint,method:()=> 'POST'},{url:()=>config.origin+q.endpoint,method:()=> 'GET'}])await assert.rejects(q.executeRead(page,config,request,{index:'logs-json-*'}),/IDENTITY_REQUIRED/);
 const request={url:()=>config.origin+q.endpoint,method:()=> 'POST',postDataJSON:()=>({params:{index:'other-*'}})};await assert.rejects(q.executeRead(page,config,request,{index:'logs-json-*'}),/INDEX_UNPROVEN/);
});
