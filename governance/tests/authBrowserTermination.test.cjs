const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {closeOwnedAuthBrowser,disconnectAuthBrowser,launchAuthVerifier}=require('../../utils/authBrowserTermination.cjs');
const {registerVerifier,reapOrphanedVerifiers}=require('../../utils/authVerifierRegistry.cjs');
for (const market of ['pe','co']) test(market+' disconnects the dedicated login client even if bootstrap newPage fails', async () => {
  const source = fs.readFileSync(path.resolve('scripts/auth-login-'+market+'.cjs'),'utf8');
  const name = 'login'+market[0].toUpperCase()+market.slice(1)+'SamsungAccount';
  const start = source.indexOf('async function '+name+'()');
  const end = source.indexOf('\n}', start);
  assert.ok(start >= 0 && end > start);
  const failed = new Error('Target page, context or browser has been closed');
  const context = {pages:()=>[], newPage:async()=>{throw failed;}};
  let disconnected = 0;
  const browser = {contexts:()=>[context],close:async()=>{disconnected++;}};
  const run = require('node:vm').runInNewContext(source.slice(start,end+2)+'\n'+name, {
    connectDedicatedChrome: async()=>browser, closeDedicatedDevTools:async()=>{},
    discardRejectedAccountPages:async()=>{}, findRenderedPePage:async()=>null,
    findRenderedCoPage:async()=>null, homeUrl:'https://stg2.shop.samsung.com/pe/',
    require: require('node:module').createRequire(path.resolve('scripts/auth-login-'+market+'.cjs')),
  });
  await assert.rejects(run(), error=>error===failed);
  assert.equal(disconnected,1);
});
test('a verifier released between directory listing and read is already gone',async t=>{
  const f=registry();
  try {
    const file=path.join(f.folder,'a1.json');
    fs.writeFileSync(file,'{}');
    const read=fs.readFileSync;
    t.mock.method(fs,'readFileSync',function(name,...args){
      if(name===file)fs.unlinkSync(file);
      return read.call(this,name,...args);
    });
    const r=await reapOrphanedVerifiers({platform:'win32',folder:f.folder,
      probe:()=>assert.fail('no browser ownership to inspect'),stop:()=>assert.fail('no browser to stop')});
    assert.equal(r.unproven,0);
    assert.equal(r.absent,1);
  } finally {f.cleanup();}
});
test('a corrupt verifier journal still fails closed',async()=>{
  const f=registry();
  try {
    fs.writeFileSync(path.join(f.folder,'a1.json'),'{');
    const r=await reapOrphanedVerifiers({platform:'win32',folder:f.folder});
    assert.equal(r.unproven,1);
    assert.equal(r.absent,0);
  } finally {f.cleanup();}
});
function browser(){const b=new EventEmitter();b.isConnected=()=>!b.ended;b.newBrowserCDPSession=async()=>({send:async()=>{b.ended=true;b.emit('disconnected');}});return b;}
const profileDir=path.resolve('playwright/profiles/epp/fixture/s2-mx-qa'),owner={pid:12345,createdAt:'2026-12-02T10:00:00Z'};
test('graceful closure waits for actual disconnect and removes its event listener',async()=>{const b=browser();assert.equal(await closeOwnedAuthBrowser(b,{timeoutMs:30}),true);assert.equal(b.listenerCount('disconnected'),0);});
test('a hung CDP operation can stop only the revalidated same dedicated profile process',async()=>{const b=browser();b.newBrowserCDPSession=()=>new Promise(()=>{});let stopped=0;assert.equal(await closeOwnedAuthBrowser(b,{profileDir,timeoutMs:15},{platform:'win32',probe:()=>({known:true,browsers:[owner]}),stop:(p,o)=>{assert.equal(p,profileDir);assert.deepEqual(o,owner);stopped++;return true;}}),true);assert.equal(stopped,1);});
for(const mode of ['unknown','pid-reused','creation-changed','two-owners'])test('bounded closure preserves '+mode+' processes',async()=>{const b=browser();b.newBrowserCDPSession=()=>new Promise(()=>{});let calls=0;await assert.rejects(closeOwnedAuthBrowser(b,{profileDir,timeoutMs:10},{platform:'win32',probe:()=>{calls++;return calls===1?{known:true,browsers:[owner]}:mode==='unknown'?{known:false}:mode==='two-owners'?{known:true,browsers:[owner,owner]}:{known:true,browsers:[{...owner,...(mode==='pid-reused'?{pid:54321}:{createdAt:'new-process'})}]};},stop:()=>assert.fail('unproven ownership must survive')}),{code:'AUTH_BROWSER_CLOSE_TIMEOUT'});});
test('a newly opened human gate prevents both protocol closure and process fallback',async()=>{const b=browser();let allowed=true;b.newBrowserCDPSession=async()=>{allowed=false;return{send:()=>assert.fail('new challenge'),detach:async()=>{}};};await assert.rejects(closeOwnedAuthBrowser(b,{profileDir,timeoutMs:10,canClose:()=>allowed},{platform:'win32',probe:()=>({known:true,browsers:[owner]}),stop:()=>assert.fail('active challenge')}));assert.equal(b.ended,undefined);});
test('disconnect deadline cannot strand a lease behind a stuck transport',async()=>{await disconnectAuthBrowser({close:()=>new Promise(()=>{})},10);});
test('Base verifier launcher cleans its own process even when the browser connection fails',async()=>{const child=new EventEmitter();child.kill=()=>{};child.exitCode=null;let killed=0;await assert.rejects(launchAuthVerifier({launchServer:async()=>({process:()=>child,wsEndpoint:()=> 'ws://fixture',kill:async()=>{killed++;child.exitCode=0;child.emit('exit');}}),connect:async()=>{throw Error('fixture connect failed');}},{}),/connect failed/);assert.equal(killed,1);});
function registry(){const folder=fs.mkdtempSync(path.join(os.tmpdir(),'auth-registry-test-'));const profile=path.join(os.tmpdir(),'playwright_chromiumdev_profile-fixture');return{folder,profile,cleanup:()=>fs.rmSync(folder,{recursive:true,force:true})};}
for(const mode of ['active','orphan','reused','unknown'])test('verifier journal distinguishes '+mode+' without touching unrelated processes',async()=>{const f=registry();try{const child={pid:12345,spawnargs:['--user-data-dir='+f.profile],exitCode:null,signalCode:null};const controller={pid:22,createdAt:'2026-12-02T09:00:00Z'};assert.equal(registerVerifier({process:()=>child},{folder:f.folder,pid:22,platform:'win32',probe:()=>({known:true,browsers:[owner],owner:controller})}).registered,true);let stops=0;const r=await reapOrphanedVerifiers({platform:'win32',folder:f.folder,probe:()=>mode==='unknown'?{known:false}:{known:true,owner:mode==='active'?controller:null,browsers:[mode==='reused'?{...owner,createdAt:'reused'}:owner]},stop:()=>{stops++;return true;}});assert.equal(stops,mode==='orphan'?1:0);assert.equal(r.closed,mode==='orphan'?1:0);if(mode==='active')assert.equal(r.active,1);}finally{f.cleanup();}});
test('personal profile can never be registered as an automation verifier',()=>{const f=registry();try{const r=registerVerifier({process:()=>({pid:12345,spawnargs:['--user-data-dir='+path.join(os.tmpdir(),'personal-browser')]})},{folder:f.folder,platform:'win32',probe:()=>assert.fail('personal profile probe')});assert.equal(r.registered,false);assert.deepEqual(fs.readdirSync(f.folder),[]);}finally{f.cleanup();}});

test('a stale verifier reaper lease is reclaimed through the existing ownership mechanism',async()=>{const f=registry();try{const child={pid:12345,spawnargs:['--user-data-dir='+f.profile],exitCode:null};registerVerifier({process:()=>child},{folder:f.folder,pid:22,platform:'win32',probe:()=>({known:true,browsers:[owner],owner:{pid:22,createdAt:'2026-12-02T09:00:00Z'}})});const name=fs.readdirSync(f.folder).find(x=>x.endsWith('.json'));const lock=path.join(f.folder,'.cleanup',name,'s1-mx.lock');fs.mkdirSync(path.join(lock,'members'),{recursive:true});fs.writeFileSync(path.join(lock,'owner.json'),JSON.stringify({pid:2147483647,hostname:os.hostname(),token:'synthetic-token'}));const r=await reapOrphanedVerifiers({folder:f.folder,platform:'win32',probe:()=>({known:true,owner:null,browsers:[owner]}),stop:()=>true});assert.equal(r.closed,1);assert.equal(fs.existsSync(lock),false);}finally{f.cleanup();}});

test('verified close preserves personal origins, another environment and business pages',()=>{const {verifiedBrowserMayClose}=require('../../utils/authBrowserLifecycle.cjs');for(const url of ['http://example.invalid/','https://example.invalid/','https://account.samsung.com/iam/oauth2/authorize','https://stg.shop.samsung.com/mx/','https://stg2.shop.samsung.com/mx/cart','https://stg2.shop.samsung.com/mx/multistore/fixture/fixture/checkout/one'])assert.equal(verifiedBrowserMayClose({contexts:()=>[{pages:()=>[{url:()=>url}]}]},{market:'mx',environment:'S2'}),false);});

if(process.platform==='win32')test('Windows inventory separates its switch from its result array without exposing command lines',()=>{const {execFileSync}=require('node:child_process');const quote=x=>"'"+x.replaceAll("'","''")+"'";const script=path.resolve('scripts/auth-probe-browser.ps1');const profile=path.resolve('playwright/profiles/s2-mx-qa');const fake='chrome.exe --user-data-dir="'+profile+'"';const code='function Get-CimInstance { param($ClassName,$Filter) [pscustomobject]@{CommandLine='+quote(fake)+';ProcessId=12345;ParentProcessId=1;CreationDate=[datetime]::UtcNow} }; & '+quote(script)+' -Inventory -SkipListeners';const shell=path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe');const r=JSON.parse(execFileSync(shell,['-NoProfile','-NonInteractive','-Command',code],{encoding:'utf8',windowsHide:true,timeout:20000}));assert.equal(r.known,true);assert.ok(Array.isArray(r.inventory));assert.equal(r.inventory.length,1);assert.equal(r.inventory[0].pid,12345);assert.equal(r.inventory[0].kind,'WORKSPACE_PROFILE');assert.ok(!JSON.stringify(r).includes('CommandLine'));});

test('positive exact-profile ownership remains usable when unrelated browsers are not inspectable',async()=>{const b=browser();b.newBrowserCDPSession=()=>new Promise(()=>{});let stopped=0;await closeOwnedAuthBrowser(b,{profileDir,timeoutMs:10},{platform:'win32',probe:()=>({known:false,targetKnown:true,browsers:[owner]}),stop:()=>{stopped++;return true;}});assert.equal(stopped,1);});

test('a scoped ownership flag without a process cannot prove profile absence or authorize launch',async()=>{const {recoverAuthBrowserEndpoint}=require('../../utils/authBrowserEndpoint.cjs');await assert.rejects(recoverAuthBrowserEndpoint(profileDir,{platform:'win32',probe:()=>({known:false,targetKnown:true,browsers:[]}),pause:async()=>{},request:()=>assert.fail('unproven endpoint')}),{code:'AUTH_BROWSER_ENDPOINT_UNAVAILABLE'});});
