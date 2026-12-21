const {test}=require('node:test'); const assert=require('node:assert/strict'); const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const {acquireMarketLease,registerLeaseProcess}=require('../../utils/authMarketLease.cjs');
test('Windows EPERM requires a complete process inventory proving absence', () => {
  const {processAlive}=require('../../utils/authMarketLease.cjs');
  const probe=()=>{throw Object.assign(Error('access denied'),{code:'EPERM'});};
  for(const inspect of [()=>null,()=>Date.now(),()=>{throw Error('timeout');}])
    assert.equal(processAlive(8860,{probe,inspect}),true);
  assert.equal(processAlive(8860,{probe,inspect:()=> 'ABSENT'}),false);
  assert.equal(processAlive(process.pid,{inspect:()=> 'ABSENT'}),true);
  assert.equal(processAlive(-1,{probe,inspect:()=> 'ABSENT'}),true);
});
function fixture(){const directory=fs.mkdtempSync(path.join(os.tmpdir(),'smb-auth-lease-test-'));return {directory,cleanup:()=>fs.rmdirSync(directory)};}
test('same-boot reused child PID releases only after process start is proven newer than registration', () => {
 const f=fixture(), options={directory:f.directory,env:{}};
 const original=acquireMarketLease('co','S2',{...options,pid:123456789});
 const folder=path.join(f.directory,'s2-co.lock');
 const owner=JSON.parse(fs.readFileSync(path.join(folder,'owner.json')));
 const file=path.join(folder,'members','child.json');
 fs.writeFileSync(file,JSON.stringify({pid:87708,token:owner.token}));
 const registered=fs.statSync(file).mtimeMs;
 const acquire=startedAt=>acquireMarketLease('co','S2',{...options,alive:pid=>pid===87708,startedAt});
 let replacement;
 try {
   for(const start of [()=>registered-100,()=>registered+1000,()=>null,()=>{throw Error('access denied');}])
     assert.throws(()=>acquire(start),e=>e.code==='AUTH_BUSY');
   assert.throws(()=>acquireMarketLease('co','S2',{...options,alive:()=>true,startedAt:()=>registered+60000}),e=>e.code==='AUTH_BUSY');
   replacement=acquire(()=>registered+60000);
   original();
   assert.ok(fs.existsSync(path.join(folder,'owner.json')));
 } finally {
   replacement?.();
   if(fs.existsSync(file))fs.unlinkSync(file);
   original();f.cleanup();
 }
});
test('market lease excludes competitors but permits other markets and verified inherited children',()=>{
 const f=fixture();let a,b;try{a=acquireMarketLease('mx','S2',{directory:f.directory,env:{}});assert.throws(()=>acquireMarketLease('mx','S2',{directory:f.directory,env:{}}),e=>e.code==='AUTH_BUSY');b=acquireMarketLease('co','S2',{directory:f.directory,env:{}});const inherited=acquireMarketLease('mx','S2',{directory:f.directory,env:a.env});inherited();assert.throws(()=>acquireMarketLease('mx','S2',{directory:f.directory,env:{}}),e=>e.code==='AUTH_BUSY');}finally{b?.();a?.();f.cleanup();}
});
test('a child registration prevents release until the child finishes',()=>{
 const f=fixture();const release=acquireMarketLease('mx','S2',{directory:f.directory,env:{}});const leave=registerLeaseProcess(release.env);try{assert.throws(release,e=>e.code==='AUTH_BUSY');}finally{leave();release();f.cleanup();}
});
test('dead owner is not reclaimed while a registered child is alive',()=>{
 const f=fixture();const release=acquireMarketLease('mx','S2',{directory:f.directory,env:{}});const leave=registerLeaseProcess(release.env);
 const ownerFile=path.join(f.directory,'s2-mx.lock','owner.json');const owner=JSON.parse(fs.readFileSync(ownerFile));owner.pid=123456789;fs.writeFileSync(ownerFile,JSON.stringify(owner));
 try{assert.throws(()=>acquireMarketLease('mx','S2',{directory:f.directory,env:{},alive:pid=>pid===process.pid}),e=>e.code==='AUTH_BUSY');}finally{leave();release();f.cleanup();}
});
test('proven dead owner is reclaimed without age based takeover',()=>{
 const f=fixture();const stale=acquireMarketLease('mx','S2',{directory:f.directory,env:{},pid:123456789});let live;
 try{live=acquireMarketLease('mx','S2',{directory:f.directory,env:{},alive:()=>false});stale();assert.ok(fs.existsSync(path.join(f.directory,'s2-mx.lock')));}finally{live?.();f.cleanup();}
});
test('wrong inherited token cannot adopt an active market lease',()=>{
 const f=fixture();const release=acquireMarketLease('mx','S2',{directory:f.directory,env:{}});try{assert.throws(()=>acquireMarketLease('mx','S2',{directory:f.directory,env:{...release.env,AUTH_MARKET_LEASE:'wrong'}}),e=>e.code==='AUTH_BUSY');}finally{release();f.cleanup();}
});

test('release prunes only a proven dead child registration',()=>{const directory=fs.mkdtempSync(path.join(os.tmpdir(),'smb-dead-member-'));const release=acquireMarketLease('co','S2',{directory,env:{},alive:pid=>pid===process.pid});try{const leave=registerLeaseProcess(release.env,999999999);release();leave();assert.deepEqual(fs.readdirSync(directory),[]);}finally{if(!fs.readdirSync(directory).length)fs.rmdirSync(directory);}});

for(const liveMember of [false,true])test(`OS reboot proof handles reused PIDs without stealing post-boot members: ${liveMember}`,()=>{const f=fixture(),bootStartedAt=Date.now()-10000;let replacement;const old=acquireMarketLease('mx','S2',{directory:f.directory,env:{},pid:123456789});const folder=path.join(f.directory,'s2-mx.lock'),owner=JSON.parse(fs.readFileSync(path.join(folder,'owner.json'))),member=path.join(folder,'members','fixture.json');fs.writeFileSync(member,JSON.stringify({pid:987654321,token:owner.token}));const previousBoot=new Date(bootStartedAt-60000);fs.utimesSync(path.join(folder,'owner.json'),previousBoot,previousBoot);if(!liveMember)fs.utimesSync(member,previousBoot,previousBoot);try{if(liveMember)assert.throws(()=>acquireMarketLease('mx','S2',{directory:f.directory,env:{},bootStartedAt,alive:()=>true}),e=>e.code==='AUTH_BUSY');else{replacement=acquireMarketLease('mx','S2',{directory:f.directory,env:{},bootStartedAt,alive:()=>true});assert.ok(replacement);assert.equal(fs.readdirSync(path.join(folder,'members')).length,0);}}finally{replacement?.();if(fs.existsSync(member))fs.unlinkSync(member);old();f.cleanup();}});
