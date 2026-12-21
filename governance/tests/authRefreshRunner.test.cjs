const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { refreshAuth, runAuthChild, acquireRefreshLock } = require('../../utils/authRefreshRunner.cjs');

test('manual verified close reconciles only the retained browser and preserves publication and the other account', () => {
  const { reconcileVerifiedClose } = require('../../utils/authRefreshRunner.cjs');
  const identity = { market: 'co', environment: 'S2', slot: 'primary' };
  const primary = 'a'.repeat(64), second = 'b'.repeat(64);
  const state = { pendingClose: { primary, second }, human: { primary: true, second: true },
    handoff: { primary: {}, second: {} }, publishedFileHash: 'unchanged' };
  const writes = [];
  const store = { readCheckpoint: () => structuredClone(state), saveCheckpoint: (...args) => writes.push(args) };
  for (const value of [undefined, '', second]) assert.equal(reconcileVerifiedClose(identity, value, store), false);
  state.securityBlocks = { primary: { reason: 'SAMSUNG_ACCOUNT_SECURITY_BLOCKED' } };
  assert.equal(reconcileVerifiedClose(identity, primary, store), false);
  assert.equal(writes.length, 0);
  delete state.securityBlocks;
  assert.equal(reconcileVerifiedClose(identity, primary, store), true);
  assert.deepEqual(writes, [['co', 'S2', { pendingClose: { second }, human: { second: true },
    handoff: { second: {} }, publishedFileHash: 'unchanged' }]]);
});

async function scenario({ market = 'mx', environment = 'S2', slot = 'primary', statuses = [0, 0, 0], manual = false, publish = false } = {}) {
  const calls = [], output = []; let released = 0;
  const env = { [`${market.toUpperCase()}_AUTH_MANUAL`]: manual ? '1' : '0', JENKINS_AUTH_PUBLISH: publish ? '1' : '0' };
  const result = refreshAuth({ market, environment, slot, env, publishScript: `publish-${market}` }, {
    log: line => output.push(line), acquireMarket: () => () => {}, acquire: () => () => released++,
    securityGate:async()=>null,
    captureBrowser: async () => null, checkpoints: { readCheckpoint: () => ({}) },
    runChild: async (script, actualEnv, options) => { calls.push({ script, env: actualEnv, options }); return statuses.shift() ?? 0; },
  });
  let error; try { await result; } catch (failure) { error = failure; }
  return { calls, output: output.join('\n'), released, error };
}

for (const market of ['mx', 'pe', 'co', 'cl']) for (const environment of ['S1', 'S2']) {
  test(`${market} ${environment} READY requires login, fresh verification and packaging`, async () => {
    const s = await scenario({ market, environment });
    assert.equal(s.error, undefined); assert.equal(s.released, 1);
    assert.deepEqual(s.calls.map(x => x.script), [`scripts/auth-login-${market}.cjs`, `scripts/auth-verify-${market}.cjs`, `scripts/auth-package-${market}.cjs`]);
    assert.equal(s.calls[1].env[`${market.toUpperCase()}_AUTH_AUTO_RENEW`], '0');
    assert.match(s.output, /READY/); assert.doesNotMatch(s.output, /attempt 1\/3/);
  });
}

for (const status of [1, 20, 73, 78]) test(`exit ${status} stops without blind login retries or false READY`, async () => {
  const s = await scenario({ statuses: [status] });
  assert.ok(s.error); assert.equal(s.calls.length, 1); assert.equal(s.released, 1);
  assert.doesNotMatch(s.output, /READY/);
});

test('only a lost browser may reconnect once; repeated loss is bounded', async () => {
  const recovered = await scenario({ statuses: [75, 0, 0, 0] });
  assert.equal(recovered.error, undefined); assert.equal(recovered.calls.length, 4);
  const repeated = await scenario({ statuses: [75, 75] });
  assert.ok(repeated.error); assert.equal(repeated.calls.length, 2);
});

test('manual/second-account verification never restarts the login', async () => {
  const s = await scenario({ slot: 'second', manual: true, statuses: [75] });
  assert.ok(s.error); assert.equal(s.calls.length, 1); assert.doesNotMatch(s.output, /READY/);
});
test('closed pre-password human-gate authorization renews once, never loops or publishes an unresolved attempt',async()=>{
 const recovered=await scenario({statuses:[76,0,0,0]});
 assert.equal(recovered.error,undefined);assert.equal(recovered.calls.length,4);
 const repeated=await scenario({statuses:[76,76],publish:true});
 assert.ok(repeated.error);assert.equal(repeated.calls.length,2);assert.doesNotMatch(repeated.output,/READY/);
 const manual=await scenario({slot:'second',manual:true,statuses:[76]});
 assert.ok(manual.error);assert.equal(manual.calls.length,1);
});

test('a fresh manual login clears an older human handoff only with proof of both profile exits', async () => {
  for (const mode of ['closed', 'active', 'unknown', 'replaced', 'denied', 'failed']) {
    const old = 'a'.repeat(64), other = 'b'.repeat(64);
    let state = { pendingClose: { primary: other, second: old }, human: { second: true },
      handoff: { second: { passwordAttempted: true } }, securityBlocks: { primary: { reason: 'denied' } } };
    let probes = 0, saves = 0;
    await refreshAuth({market:'co', environment:'S2', slot:'second', env:{ CO_AUTH_MANUAL:'1' }}, {
      acquireMarket: () => () => {}, acquire: () => () => {}, log() {}, securityGate: async () => null,
      checkpoints: {
        readCheckpoint: () => structuredClone(state),
        saveCheckpoint: (market, environment, next) => { saves++; state = next; },
      },
      browserClosed: async ({ slot }) => {
        assert.equal(slot, 'second');
        if (++probes === 1) return mode !== 'active';
        if (mode === 'replaced') state.pendingClose.second = 'd'.repeat(64);
        if (mode === 'denied') state.securityBlocks.second = { reason: 'denied' };
        return mode !== 'unknown';
      },
      captureBrowser: async () => ({ fingerprint:'c'.repeat(64), dispose() {},
        closeVerified: async () => mode !== 'failed' }),
      runChild: async () => 0,
    });
    assert.equal(saves, mode === 'closed' ? 1 : 0);
    assert.equal(state.human.second, mode === 'closed' ? undefined : true);
    assert.equal(state.pendingClose.primary, other);
    assert.equal(state.securityBlocks.primary.reason, 'denied');
  }
});

test('expired authorization reconciles the unchanged old marker only after verification and proven profile exit', async () => {
  for (const mode of ['closed', 'unknown', 'changed', 'lost', 'failed', 'unverified']) {
    const original = 'a'.repeat(64), replacement = 'b'.repeat(64), second = 'c'.repeat(64);
    let state = { pendingClose: { primary: original, second }, publishedContentHash: 'keep' };
    const calls = [];
    const statuses = [mode === 'lost' ? 75 : 76, 0, mode === 'unverified' ? 20 : 0, 0];
    const work = refreshAuth({ market: 'mx', environment: 'S2', env: {} }, {
      acquireMarket: () => () => {}, acquire: () => () => {}, log() {}, securityGate: async () => null,
      checkpoints: {
        readCheckpoint: () => structuredClone(state),
        saveCheckpoint: (market, environment, next) => { calls.push('save'); state = next; },
      },
      captureBrowser: async () => ({
        fingerprint: replacement, dispose() {},
        closeVerified: async () => { calls.push('close'); return mode !== 'failed'; },
      }),
      browserClosed: async identity => {
        assert.equal(identity.slot, 'primary');
        calls.push('probe');
        if (mode === 'changed') state.pendingClose.primary = 'd'.repeat(64);
        return mode !== 'unknown';
      },
      runChild: async script => { calls.push(script); return statuses.shift(); },
    });
    if (mode === 'unverified') await assert.rejects(work);
    else await work;
    assert.equal(state.pendingClose.second, second);
    assert.equal(state.publishedContentHash, 'keep');
    assert.equal(state.pendingClose.primary, mode === 'closed' ? undefined : mode === 'changed' ? 'd'.repeat(64) : original);
    if (mode === 'closed') assert.deepEqual(calls.slice(2), ['scripts/auth-verify-mx.cjs', 'close', 'probe', 'save', 'scripts/auth-package-mx.cjs']);
    else assert.ok(!calls.includes('save'));
  }
});

test('human verification stops before verify/package without a false READY', async () => {
  const s = await scenario({ statuses: [79] });
  assert.equal(s.error.code, 'AUTH_HUMAN_REQUIRED');
  assert.equal(s.calls.length, 1); assert.doesNotMatch(s.output, /READY/);
});

test('a rejected verified session cannot be packaged or published', async () => {
  const s = await scenario({ statuses: [0, 20], publish: true });
  assert.ok(s.error); assert.equal(s.calls.length, 2); assert.doesNotMatch(s.output, /READY/);
});

for (const market of ['mx', 'pe', 'co', 'cl']) for (const environment of ['S1', 'S2']) {
  test(`${market} ${environment} operator forwards environment and supported identity slot to every phase`, async () => {
    const calls = [], pending = [];
    const upper = market.toUpperCase();
    const runtime = { env: { [`${upper}_QST_ENVIRONMENT`]: environment, [`${upper}_AUTH_SLOT`]: market === 'pe' ? 'primary' : 'second' }, exitCode: 0 };
    vm.runInNewContext(fs.readFileSync(`scripts/auth-refresh-${market}.cjs`, 'utf8'), {
      process: runtime, console: { log() {}, error() {} }, require: name => {
        assert.equal(name, '../utils/authRefreshRunner.cjs');
        return { refreshAuth: options => { const work = refreshAuth(options, {
          acquireMarket: () => () => {}, acquire: () => () => {}, log() {}, securityGate:async()=>null, captureBrowser: async () => null, runChild: async (script, env) => { calls.push({ script, env }); return 0; },
        }); pending.push(work); return work; } };
      },
    });
    await Promise.all(pending);
    assert.equal(calls.length, 3);
    for (const call of calls) {
      assert.equal(call.env[`${upper}_QST_ENVIRONMENT`], environment);
      assert.equal(call.env[`${upper}_AUTH_SLOT`], market === 'pe' ? 'primary' : 'second');
      if (market !== 'pe') assert.equal(call.env[`${upper}_AUTH_MANUAL`], '1');
    }
  });
}

test('same market/env/slot cannot run two refresh pipelines concurrently', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-refresh-lock-'));
  let release;
  try {
    release = acquireRefreshLock('mx', 'S2', 'second', directory);
    assert.throws(() => acquireRefreshLock('mx', 'S2', 'second', directory), /already active/);
    const other = acquireRefreshLock('mx', 'S1', 'second', directory); other();
    release(); release = acquireRefreshLock('mx', 'S2', 'second', directory);
  } finally { release?.(); fs.rmdirSync(directory); }
});

test('a silent child emits progress and its watchdog bounds stalled startup', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-refresh-child-'));
  const file = path.join(directory, 'child.cjs');
  fs.writeFileSync(file, 'setTimeout(() => process.exit(0), 150);');
  try {
    const output = [];
    assert.equal(await runAuthChild(file, process.env, { label: 'fixture', log: line => output.push(line), timeoutMs: 60000, heartbeatMs: 50 }), 0);
    assert.ok(output.some(line => /active/.test(line)));
    fs.writeFileSync(file, 'setInterval(() => {}, 1000);');
    await assert.rejects(runAuthChild(file, process.env, { label: 'fixture', log() {}, timeoutMs: 100, heartbeatMs: 50 }), /bounded wait/);
  } finally { fs.unlinkSync(file); fs.rmdirSync(directory); }
});

test('recorded security denial prevents all refresh children and closes only a denied owned window',async()=>{let recorded=0,closed=0;await assert.rejects(refreshAuth({market:'pe',environment:'S2',env:{}},{acquireMarket:()=>()=>{},acquire:()=>()=>{},log(){},securityGate:async()=>({reason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED'}),recordSecurity:()=>recorded++,captureBrowser:async()=>({closeSecurityBlocked:async persist=>{await persist();closed++;},dispose:async()=>{}}),runChild:()=>assert.fail('provider denial cannot replay login')}),{code:'AUTH_SECURITY_BLOCKED'});assert.equal(recorded,1);assert.equal(closed,1);});

test('pre-reboot refresh lock is reclaimed even if Windows has recycled its PID',()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'auth-reboot-lock-'));try{const file=path.join(dir,'.refresh-mx-s2-primary.lock');fs.writeFileSync(file,JSON.stringify({pid:process.pid,started:1}));const release=acquireRefreshLock('mx','S2','primary',dir,{bootStartedAt:10000});release();assert.equal(fs.existsSync(file),false);}finally{fs.rmSync(dir,{recursive:true,force:true});}});
