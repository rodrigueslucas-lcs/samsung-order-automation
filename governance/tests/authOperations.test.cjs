const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {beginCycle,readCycles,prune,cleanCycle,SLOTS}=require('../../utils/authOperationsStore.cjs');
const {schedulerView,readScheduler}=require('../../utils/authOperationsScheduler.cjs');
const {buildModel,legacyCycles}=require('../../reporting/auth-operations/model.cjs');
const {render}=require('../../reporting/auth-operations/render.cjs');
const {main:dashboard}=require('../../scripts/auth-operations-dashboard.cjs');
const {main:keepalive}=require('../../scripts/auth-keepalive-once.cjs');
const NOW=Date.parse('2026-10-24T04:00:00Z');
test('standalone receipt requires the correct market, host, slot and unchanged storage pair',t=>{
  const {verificationReceipts}=require('../../scripts/auth-operations-dashboard.cjs');
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'verified-proof-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const prefix=path.join(root,'playwright/.auth/mx-s2-second');
  fs.mkdirSync(path.dirname(prefix),{recursive:true});
  const touch=suffix=>{fs.writeFileSync(prefix+suffix,'not JSON');return fs.statSync(prefix+suffix).mtimeMs;};
  const marker={environment:'S2',hostname:'stg2.shop.samsung.com',slot:'second',verifiedAt:at,
    authStateMtimeMs:touch('-user.json'),sessionStorageMtimeMs:touch('-session-storage.json')};
  const read=patch=>{
    fs.writeFileSync(prefix+'-verified.json',JSON.stringify({...marker,...patch}));
    return verificationReceipts(root,'S2');
  };
  assert.deepEqual(read({}),[{market:'mx',environment:'S2',slot:'second',at}]);
  for(const patch of [{slot:'primary'},{environment:'S1'},{hostname:'stg.shop.samsung.com'},{authStateMtimeMs:0},{sessionStorageMtimeMs:0}])assert.deepEqual(read(patch),[]);
  fs.unlinkSync(prefix+'-user.json');
  assert.deepEqual(read({}),[]);
});
test('standalone verification survives BUSY without creating a cycle or displacing a newer denial',()=>{
  const receipt={market:'mx',slot:'primary',environment:'S2',at:new Date(NOW-60000).toISOString()};
  const check=(status,proof=receipt)=>buildModel({now:NOW,cycles:[cycle({identities:[{market:'mx',slot:'primary',status}],finalized:[]})],verificationReceipts:[proof]});
  const busy=check('BUSY');
  assert.equal(busy.metrics.healthy,1);
  assert.equal(busy.sessions[0].lastVerified,receipt.at);
  assert.equal(busy.sessions[0].lastOutcome,'BUSY');
  assert.equal(busy.sessions[0].jenkins,'UNKNOWN');
  assert.equal(busy.metrics.cycles,1);
  assert.equal(busy.metrics.healthyCycles,0);
  for(const status of ['FAILED','NEEDS_REFRESH','HUMAN_REQUIRED','VERIFYING','REFRESHING'])assert.equal(check(status).metrics.healthy,0);
  for(const delta of [60000,-31*60000])assert.equal(check('BUSY',{...receipt,at:new Date(NOW+delta).toISOString()}).metrics.healthy,0);
});
const at=new Date(NOW).toISOString();
const identities=()=>Object.entries(SLOTS).flatMap(([market,slots])=>slots.map(slot=>({market,slot,status:'HEALTHY',attempts:1,verifyDurationMs:50})));
const cycle=(overrides={})=>({schemaVersion:1,environment:'S2',startedAt:at,finishedAt:at,state:'COMPLETE',identities:identities(),finalized:[{market:'mx',status:'READY',changed:false,published:false,synchronized:true}],events:[],...overrides});
const scheduler=()=>schedulerView({known:true,enabled:true,startupEnabled:true,ignoreNew:true,interactiveOnly:true,interval:'PT15M',lastRun:at,nextRun:new Date(NOW+900000).toISOString(),lastResult:0},NOW);
const model=(input={})=>buildModel({cycles:[cycle()],scheduler:scheduler(),now:NOW,...input});
function temporary(t){const folder=fs.mkdtempSync(path.join(os.tmpdir(),'smb-auth-ops-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));return folder;}

test('eight HEALTHY identities are separate table rows; MX/CO SECOND never collapses into FIRST',()=>{const m=model();const html=render(m);assert.equal(m.metrics.healthy,8);assert.equal(m.sessions.length,8);assert.equal((html.match(/data-identity=/g)||[]).length,8);for(const market of ['mx','pe','co','cl'])assert.deepEqual(m.sessions.filter(s=>s.market===market).map(s=>s.slot),['primary','second']);assert.match(html,/8<em> \/ 8/);assert.match(html,/READ ONLY/);});
for(const status of ['HUMAN_REQUIRED','BUSY','UNPROVEN','RECOVERED','WAITING_PRIMARY','TRANSIENT_ERROR','FAILED'])test(status+' is rendered without inventing HEALTHY',()=>{const rows=identities();rows[0].status=status;const m=model({cycles:[cycle({identities:rows})]});assert.equal(m.sessions[0].status,status);assert.equal(m.metrics.healthy,['RECOVERED'].includes(status)?8:7);const html=render(m);if(status==='HUMAN_REQUIRED'){assert.match(html,/MANUAL ACTION REQUIRED/);assert.match(html,/Last attempt/);}else assert.ok(html.includes(status.replaceAll('_',' '))||html.includes('WAITING FIRST')||html.includes('VERIFICATION UNAVAILABLE'));});
test('retry, measured durations, changed bundle and acknowledged Jenkins update are real metadata',()=>{const rows=identities();rows[0].attempts=2;const m=model({cycles:[cycle({identities:rows,finalized:[{market:'mx',status:'READY',changed:true,published:true,synchronized:true}]})]});assert.equal(m.metrics.retries,1);assert.equal(m.metrics.published,1);assert.equal(m.sessions[0].bundle,'CHANGED');assert.equal(m.sessions[0].jenkins,'UPDATED');assert.equal(m.metrics.averageVerifyMs,50);assert.match(render(m),/VERIFY RETRY/);});
test('unchanged does not claim Jenkins synchronization without acknowledgement',()=>{assert.equal(model().sessions[0].jenkins,'SYNCED');assert.equal(model({cycles:[cycle({finalized:[{market:'mx',status:'READY',published:false,changed:false}]})]}).sessions[0].jenkins,'NOT_CONFIRMED');});
test('no data and stale evidence remain unknown, never expired or healthy',()=>{const empty=model({cycles:[]});assert.equal(empty.metrics.healthy,0);assert.equal(empty.metrics.availability,null);assert.match(render(empty),/NO DATA/);const stale=buildModel({cycles:[cycle()],scheduler:scheduler(),now:NOW+3600000});assert.equal(stale.metrics.healthy,0);assert.equal(stale.sessions[0].status,'STALE');});
test('future scheduled time, immediate startup and interactive IgnoreNew are required for RUNNING',()=>{assert.equal(scheduler().status,'RUNNING');for(const change of [{enabled:false},{nextRun:new Date(NOW-300000).toISOString()},{startupEnabled:false},{ignoreNew:false},{interactiveOnly:false}]){const s=schedulerView({known:true,enabled:true,startupEnabled:true,ignoreNew:true,interactiveOnly:true,interval:'PT15M',lastRun:at,nextRun:new Date(NOW+900000).toISOString(),...change},NOW);assert.equal(s.status,change.enabled===false?'DISABLED':'DEGRADED');}});
test('unknown scheduler is visibly unavailable; non-Windows never starts a process',()=>{assert.equal(readScheduler('S2',{platform:'linux',run(){throw Error('must not run');},now:NOW}).status,'UNKNOWN');const html=render(model({scheduler:{status:'UNKNOWN'}}));assert.match(html,/Scheduler attention required/);assert.match(html,/Base Store · UNKNOWN/);assert.match(html,/Base Store scheduler <span class="chip slate"/);});
test('read-only scheduler collector requests metadata, not registration or auth',()=>{let called=0;const state=readScheduler('S2',{platform:'win32',now:NOW,run(_bin,args,options){called++;assert.match(args.at(-1),/Get-ScheduledTask/);assert.doesNotMatch(args.at(-1),/Register-ScheduledTask|Start-ScheduledTask|auth-refresh|verify/);assert.equal(options.windowsHide,true);return JSON.stringify({known:true,enabled:true,interval:'PT15M',startupEnabled:true,interactiveOnly:true,ignoreNew:true,nextRun:new Date(NOW+900000).toISOString()});}});assert.equal(called,1);assert.equal(state.status,'RUNNING');});
test('atomic cycle snapshots survive an interrupted subsequent write',t=>{const directory=temporary(t);let fail=false;const write=require('../../utils/atomicJson').writeJsonAtomically;const writer=beginCycle({environment:'S2'},{directory,now:()=>NOW,write(file,value){if(fail)throw Error('interrupted fixture write');write(file,value);}});writer.event({market:'mx',slot:'primary',status:'HEALTHY'});fail=true;assert.throws(()=>writer.event({market:'mx',slot:'primary',status:'HUMAN_REQUIRED'}));const saved=readCycles({directory});assert.equal(saved.corrupt,0);assert.equal(saved.cycles[0].identities[0].status,'HEALTHY');assert.equal(fs.readdirSync(directory).filter(n=>n.includes('.tmp')).length,0);});
test('corrupt and oversized metadata are skipped; valid history remains readable',t=>{const directory=temporary(t);beginCycle({}, {directory,now:()=>NOW}).finish(cycle());fs.writeFileSync(path.join(directory,'cycle-1761278400001-00000000-0000-0000-0000-000000000000.json'),'{broken');fs.writeFileSync(path.join(directory,'cycle-1761278400002-00000000-0000-0000-0000-000000000001.json'),'x'.repeat(262145));const r=readCycles({directory});assert.equal(r.cycles.length,1);assert.equal(r.corrupt,2);});
test('retention is bounded by age and count and never deletes unrelated files',t=>{const directory=temporary(t);for(let i=0;i<5;i++)beginCycle({}, {directory,now:()=>NOW+i}).finish(cycle());fs.writeFileSync(path.join(directory,'operator-note.txt'),'preserve');prune({directory,now:NOW+10,maxCycles:2,maxAgeMs:1000});assert.equal(readCycles({directory}).cycles.length,2);assert.ok(fs.existsSync(path.join(directory,'operator-note.txt')));prune({directory,now:NOW+2000,maxCycles:2,maxAgeMs:1000});assert.equal(readCycles({directory}).cycles.length,0);});
test('allowlist strips secrets, URLs, UIDs, raw output and bundle hashes from disk, model and HTML',t=>{const directory=temporary(t);const canary='NEVER-EXPOSE-CANARY';const writer=beginCycle({}, {directory,now:()=>NOW});writer.event({market:'mx',slot:'primary',status:'HEALTHY',email:canary+'@example.test',token:canary,uid:canary,cookies:[canary],error:canary,url:'https://example.test/?token='+canary});writer.finish({identities:[{market:'mx',slot:'primary',status:'HEALTHY',password:canary}],finalized:[{market:'mx',status:'READY',changed:false,published:false,contentHash:canary,fileHash:canary}]});const saved=readCycles({directory}).cycles;const m=model({cycles:saved});for(const value of [JSON.stringify(saved),JSON.stringify(m),render(m),fs.readFileSync(path.join(directory,fs.readdirSync(directory)[0]),'utf8')])assert.ok(!value.includes(canary));});
test('activity persists only approved market names and does not claim idle when unavailable',t=>{const directory=temporary(t);const w=beginCycle({}, {directory,now:()=>NOW});w.event({kind:'activity',idle:false,active:['Samsung-SMB-CO','secret-arbitrary-job'],queued:['Samsung-SMB-MX']});w.finish(null,'BUSY');const c=readCycles({directory}).cycles[0];assert.deepEqual(c.activity,{known:true,active:['co'],queued:['mx']});assert.equal(model({cycles:[c]}).metrics.busyCycles,1);});
test('HTML escapes untrusted visible values and disallows external refresh destinations',()=>{const m=model();m.sessions[0].bundle='<img src=x onerror=alert(1)>';const html=render(m);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img src=x/);assert.throws(()=>render(m,{refreshUrl:'https://evil.example/'}));assert.doesNotMatch(html.replace(/<script src="countdown.js\?v=[a-f0-9]{16}" defer><\/script>/,''),/<script\b|onclick=/i);});
test('legacy actual refresh evidence is marked manual, never counted as auto recovery',()=>{const cycles=legacyCycles({regional:[{generatedAt:at,environment:'S2',results:[{market:'co',slot:'primary',status:'READY',elapsedMs:1250,email:'must-drop'}]}]});const m=model({cycles});assert.equal(m.sessions.find(s=>s.market==='co'&&s.slot==='primary').status,'REFRESHED');assert.equal(m.metrics.recoveries,0);assert.equal(m.metrics.cycles,0);assert.ok(!JSON.stringify(m).includes('must-drop'));});
test('dashboard generation uses only read-only injected collectors and writes safe artifacts',async t=>{const directory=temporary(t);let calls=0;const m=await dashboard({argv:['--output='+directory,'--source-root='+directory],env:{JENKINS_URL:'http://localhost:8080',JENKINS_USER:'fixture',JENKINS_API_TOKEN:'secret-canary'},read:()=>({cycles:[cycle()],corrupt:0}),scheduler:()=>scheduler(),activity:async()=>{calls++;return{idle:true,active:[],queued:[]};},now:()=>NOW,log(){}});assert.equal(calls,1);assert.equal(m.sessions.length,8);for(const name of ['index.html','styles.css','state.json'])assert.ok(fs.existsSync(path.join(directory,name)));assert.ok(!fs.readFileSync(path.join(directory,'state.json'),'utf8').includes('secret-canary'));});
test('reporter and summary-write failure cannot turn successful auth into failure',async()=>{let ran=0;const code=await keepalive({argv:[],env:{},configure:e=>e,activity:async()=>({idle:true,active:[],queued:[]}),cycle:async options=>{ran++;options.onEvent({market:'mx',slot:'primary',status:'HEALTHY'});return{ok:true,identities:identities(),finalized:[]};},reporter(){throw Error('sensitive fixture error');},saveSummary(){throw Error('disk unavailable');},log(){}});assert.equal(ran,1);assert.equal(code,0);});
test('regional builds record BUSY for all identities and never invoke auth',async t=>{const directory=temporary(t);const code=await keepalive({argv:[],env:{AUTH_OPERATIONS_DIR:directory},configure:e=>e,activity:async()=>({idle:false,active:['SAMSUNG-SMB-AUTOMATION'],queued:[]}),cycle:async()=>{throw Error('must not run auth');},saveSummary(){},log(){}});assert.equal(code,3);const c=readCycles({directory}).cycles[0];assert.equal(c.state,'BUSY');assert.equal(c.identities.length,8);});
test('a CL build records only CL as busy and preserves actual verification for six other slots',async t=>{
 const directory=temporary(t);
 const code=await keepalive({argv:[],env:{AUTH_OPERATIONS_DIR:directory},configure:e=>e,
  activity:async()=>({idle:false,active:['Samsung-SMB-CL'],queued:[]}),
  cycle:async({markets})=>{
   assert.deepEqual(markets,['mx','pe','co']);
   const identities=markets.flatMap(market=>SLOTS[market].map(slot=>({market,slot,status:'HEALTHY'})));
   return {identities,busy:[],blocking:[],ok:true,finalized:markets.map(market=>({market,status:'READY'}))};
  },saveSummary(){},log(){}});
 assert.equal(code,3);
 const c=readCycles({directory}).cycles[0];
 assert.equal(c.identities.filter(i=>i.status==='HEALTHY').length,6);
 assert.deepEqual(c.identities.filter(i=>i.status==='BUSY').map(i=>i.market+':'+i.slot),['cl:primary','cl:second']);
});
test('a BUSY cycle cannot hide an unresolved human gate; only verified success clears it',()=>{const gate=cycle({events:[{kind:'identity',market:'mx',slot:'primary',status:'HUMAN_REQUIRED',at}],identities:[{market:'mx',slot:'primary',status:'HUMAN_REQUIRED'}]});const later=new Date(NOW+1000).toISOString();const busy=cycle({startedAt:later,finishedAt:later,state:'BUSY',identities:[{market:'mx',slot:'primary',status:'BUSY'}]});const m=model({cycles:[gate,busy]});assert.equal(m.sessions[0].status,'HUMAN_REQUIRED');assert.equal(m.sessions[0].lastOutcome,'BUSY');assert.equal(m.attention.length,1);const good=cycle({startedAt:new Date(NOW+2000).toISOString(),finishedAt:new Date(NOW+2000).toISOString()});assert.equal(model({cycles:[gate,busy,good]}).attention.length,0);});
test('future/corrupt identities cannot invent health or duplicate eight-identity success',()=>{const invalid=cycle({identities:[{market:'constructor',slot:'primary',status:'HEALTHY'},...Array(8).fill({market:'mx',slot:'primary',status:'HEALTHY'})]});assert.equal(cleanCycle(invalid).identities.length,1);assert.equal(model({cycles:[invalid]}).metrics.healthyCycles,0);const future=cycle({startedAt:new Date(NOW+86400000).toISOString()});assert.equal(model({cycles:[future]}).metrics.healthy,0);});
test('rechecking an unresolved human gate does not count as another intervention incident',()=>{const events=[0,1000,2000].map(ms=>({kind:'identity',market:'mx',slot:'primary',status:'HUMAN_REQUIRED',at:new Date(NOW+ms).toISOString()}));assert.equal(model({cycles:[cycle({events,identities:[]})]}).metrics.human,1);events.push({kind:'identity',market:'mx',slot:'primary',status:'HEALTHY',at:new Date(NOW+3000).toISOString()},{kind:'identity',market:'mx',slot:'primary',status:'HUMAN_REQUIRED',at:new Date(NOW+4000).toISOString()});assert.equal(model({cycles:[cycle({events,identities:[]})]}).metrics.human,2);});


test('LAN display origin stays separate from loopback API credentials',async t=>{const directory=temporary(t);fs.mkdirSync(require('node:path').join(directory,'playwright/.auth'),{recursive:true});fs.writeFileSync(require('node:path').join(directory,'playwright/.auth/jenkins-publisher.local.json'),JSON.stringify({url:'http://localhost:8080',user:'fixture',apiToken:'secret-canary',dashboardOrigin:'http://192.168.15.66:8080'}));let calls=0;await dashboard({argv:['--output='+directory,'--source-root='+directory,'--refresh-url=/userContent/samsung-smb-auth/s2/index.html'],env:{},read:()=>({cycles:[cycle()],corrupt:0}),scheduler:()=>scheduler(),activity:async env=>{calls++;assert.equal(env.JENKINS_URL,'http://localhost:8080');return{idle:true,active:[],queued:[]};},now:()=>NOW,log(){}});const html=fs.readFileSync(require('node:path').join(directory,'index.html'),'utf8');assert.equal(calls,1);assert.match(html,/data-live-dashboard="http:\/\/192.168.15.66:8080\/userContent/);assert.doesNotMatch(html,/http-equiv="refresh"/);assert.ok(!html.includes('secret-canary'));});
