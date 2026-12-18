const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const crypto=require('node:crypto');
const {acquireMarketLease}=require('../../utils/authMarketLease.cjs');const {runNodeScript}=require('../../utils/authKeepAliveRunner.cjs');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { verifyIdentity } = require('../../utils/authKeepAliveRunner.cjs');
test('leased auth child runs an isolated fixture, returns only safe audit fields, then releases its membership',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'smb-child-fixture-'));
 const name='auth-verify-fixture'+crypto.randomBytes(6).toString('hex').replace(/[0-9]/g,'a')+'.cjs';const file=path.resolve('scripts',name);
 const release=acquireMarketLease('cl','S2',{directory,env:{}});
 try{
  fs.writeFileSync(file,"console.log('AUTH_HEALTH_AUDIT '+JSON.stringify({accountPages:0,statePersisted:true}));console.error('fixture-not-a-real-secret');",{flag:'wx'});
  const result=await runNodeScript(file,{...process.env,...release.env},{timeoutMs:60000});
  assert.equal(result.code,0);assert.deepEqual(result.audit,{accountPages:0,statePersisted:true});assert.ok(!JSON.stringify(result).includes('fixture-not-a-real-secret'));
 }finally{if(fs.existsSync(file))fs.unlinkSync(file);release();fs.rmdirSync(directory);}
});

function verifierFixture(script = 'scripts/auth-verify-co.cjs', options = {}) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  const signals = [];
  child.kill = signal => {
    signals.push(signal);
    child.emit('exit', null, signal);
    child.emit('close', null, signal);
  };
  const pending = runNodeScript(script, { AUTH_KEEPALIVE: '1' }, {
    spawnChild: () => child, timeoutMs: 3000, verifierCleanupMs: 20, verifierDrainMs: 20, ...options,
  });
  const report = () => child.stdout.write('AUTH_HEALTH_AUDIT {"accountPages":0,"statePersisted":true}\n');
  return { child, pending, signals, report };
}

for (const market of ['co', 'cl', 'mx', 'pe']) {
  test(market + ' Base verifier cannot monopolize a lease after a persisted audit', async () => {
    const { report, pending, signals } = verifierFixture('scripts/auth-verify-' + market + '.cjs');
    report();
    const result = await pending;
    assert.deepEqual(signals, ['SIGTERM']);
    assert.equal(result.timedOut, true);
    assert.equal(result.diagnostic, 'VERIFICATION_TIMEOUT');
    assert.equal(result.audit.statePersisted, true);
    let attempts = 0, releases = 0;
    const check = await verifyIdentity({ market, slot:'primary', environment:'S2', env:{} }, {
      acquire: () => () => { releases++; }, log(){},
      runScript: async () => { attempts++; return result; },
      pause: () => assert.fail('supervisor timeout must not queue another verifier'),
    });
    assert.equal(check.status, 'TRANSIENT_ERROR');
    assert.equal(check.reason, 'VERIFICATION_TIMEOUT');
    assert.equal(attempts, 1);
    assert.equal(releases, 1);
  });
}

test('only a proven child exit allows abandoned verifier pipes to be drained', async () => {
  const { child, report, pending, signals } = verifierFixture();
  report();
  assert.equal(child.stdout.destroyed, false);
  child.emit('exit', 0, null);
  const result = await pending;
  assert.deepEqual(signals, []);
  assert.equal(child.stdout.destroyed && child.stderr.destroyed, true);
  assert.equal(result.timedOut, true);
  assert.equal(result.code, 21);
  assert.equal(result.diagnostic, 'VERIFICATION_TIMEOUT');
});

test('normal close drains a last audit even if exit was observed first', async () => {
  const { child, report, pending, signals } = verifierFixture();
  child.emit('exit', 0, null);
  report();
  child.emit('close', 0, null);
  const result = await pending;
  assert.equal(result.code, 0);
  assert.equal(result.timedOut, false);
  assert.deepEqual(result.audit, { accountPages:0, statePersisted:true });
  assert.deepEqual(signals, []);
});

test('a human recovery step retains its own deadline despite any audit text', async () => {
  const { child, report, pending, signals } = verifierFixture('scripts/auth-refresh-co.cjs');
  report();
  await new Promise(resolve => setTimeout(resolve, 45));
  child.emit('close', 2, null);
  assert.equal((await pending).code, 2);
  assert.deepEqual(signals, []);
});
