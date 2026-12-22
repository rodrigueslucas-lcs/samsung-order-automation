const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { plan, parse } = require('../../utils/samRunner.cjs');
const { beforePayment } = require('../../utils/samRunnerPause.cjs');
const { verifyResults } = require('../../scripts/run-sam.cjs');

test('PE Rewards recovery is explicit, single-run and cannot inherit a stale recovery request', () => {
  const run = '1797945988506-77200';
  const args = ['sam', 'SAM-25098', '--env=S2', '--headed', '--resume-rewards=' + run];
  const env = plan(args, {}).env;
  assert.equal(env.PE_REWARDS_RESUME_RUN, run);
  assert.equal(env.DST_DIRECT_ORDER_ID, 'SAM-25098');
  assert.equal(env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(plan([...args.slice(0, -1), '--new-order'], env).env.PE_REWARDS_RESUME_RUN, undefined);
  for (const other of ['--new-order', '--list', '--debug']) assert.throws(() => plan([...args, other], {}));
  for (const bad of [{ CI: '1' }, { JENKINS_URL: 'ci' }, { PE_REWARDS_CART_ADDED_AT: '1' }])
    assert.throws(() => plan(args, bad));
  for (const other of ['SAM-24915', 'SAM-25095']) assert.throws(() => plan(args.map(s => s === args[1] ? other : s), {}));
});

test('PE Rewards enables minimum redemption for one explicit S2 new order only', () => {
  const args = ['sam', 'SAM-25098', '--env=S2', '--headed'];
  const run = plan([...args, '--new-order'], {});
  assert.equal(run.env.DST_DIRECT_ORDER_ID, 'SAM-25098');
  assert.equal(run.env.ALLOW_REWARDS_REDEEM, '1');
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '1');
  assert.equal(run.env.ALLOW_PROFILE_WRITE, '0');
  assert.ok(run.env.LOCAL_SAM_ORDER_RUN);
  assert.equal(plan(args, {}).env.ALLOW_REWARDS_REDEEM, '0');
  assert.equal(plan([...args, '--new-order', '--list'], {}).env.ALLOW_REWARDS_REDEEM, '0');
});

test('MX interactive cart logout is explicit and isolated to the direct headed S2 case', () => {
  const args = ['sam', 'SAM-24986', '--env=S2', '--headed'];
  const opt = { MX_QST_CART_LOGOUT: 'interactive' };
  const run = plan(args, opt).env;
  assert.equal(run.MX_QST_DIRECT_LOGOUT_ID, args[1]);
  assert.equal(run.PLAYWRIGHT_NO_COPY_PROMPT, '1');
  assert.equal(run.ALLOW_ORDER_SUBMIT, '0');
  for (const other of [[...args, '--list'], ['sam', 'SAM-24963', '--env=S2'], ['qst', '--market=MX', '--env=S2']]) {
    const env = plan(other, run).env;
    assert.equal(env.MX_QST_DIRECT_LOGOUT_ID, undefined);
    assert.equal(env.MX_QST_CART_LOGOUT, undefined);
  }
  for (const invalid of [args.slice(0, 3), [...args, '--debug'], args.filter(x => !x.startsWith('--env')), args.map(x => x.replace('S2', 'S1'))])
    assert.throws(() => plan(invalid, opt), /Interactive MX logout/);
  assert.throws(() => plan(args, { ...opt, CI: '1' }), /Interactive MX logout/);
});

test('MX mobile checkout uses an isolated guest only for the direct S2 run by default', () => {
  const run = (id, env = {}) => plan(['sam', id, '--env=S2', '--headed'], env).env;
  const mobile = run('SAM-25016');
  assert.equal(mobile.MX_QST_STICKY_IDENTITY, 'guest');
  assert.equal(mobile.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(mobile.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(run('SAM-25016', { MX_QST_STICKY_IDENTITY: 'registered' }).MX_QST_STICKY_IDENTITY, 'registered');
  assert.equal(run('SAM-25015').MX_QST_STICKY_IDENTITY, undefined);
});

test('isolated pymesmx checks still need exclusive EPP when Base Store is under maintenance', () => {
  const { acquireForSam } = require('../../scripts/run-sam.cjs');
  const busy = Object.assign(Error('maintenance'), {code:'AUTH_BUSY',keepAlive:true});
  const run = plan(['sam','SAM-25036','--env=S2','--suite=DST'], {MX_EPP_PROGRAM:'pymesmx'});
  let owned = false;
  const opts = {waitMs:0, acquire:()=>{throw busy;}, acquireEpp:()=>{
    if (owned) throw busy;
    owned = true;
    return {env:{AUTH_MARKET_LEASE:'epp',EPP_LEASE_TOKEN:'epp'},release:()=>{owned=false;}};
  }};
  const release = acquireForSam(run,opts);
  assert.equal(release.env.AUTH_MARKET_LEASE,'epp');
  assert.throws(()=>acquireForSam(run,opts),{code:'AUTH_BUSY'});
  release();
  assert.equal(owned,false);
  for (const id of ['SAM-25025','SAM-25027','SAM-25028']) {
    const cart = plan(['sam',id,'--env=S2','--suite=DST'], {MX_EPP_PROGRAM:'pymesmx'});
    const unlock = acquireForSam(cart, opts);
    assert.equal(owned, true);
    assert.throws(() => acquireForSam(run, opts), {code:'AUTH_BUSY'});
    unlock();
    assert.throws(() => acquireForSam({...cart,cases:[{...cart.cases[0],kind:'receipt'}]}, opts), {code:'AUTH_BUSY'});
  }
  for (const env of [{CI:'1'},{BUILD_TAG:'ci'},{AUTH_MARKET_LEASE:'inherited'},{ALLOW_PROFILE_WRITE:'1'},{ALLOW_ORDER_SUBMIT:'1'},
    {ALLOW_PAYMENT_SUBMIT:'1'},{ALLOW_REWARDS_REDEEM:'1'},{ALLOW_CRONJOB_RUN:'1'},{MX_EPP_AUTH_SLOT:'second'}])
    assert.throws(()=>acquireForSam({...run,env:{...run.env,...env}},opts),{code:'AUTH_BUSY'});
  assert.throws(()=>acquireForSam({...run,id:'SAM-25040'},opts),{code:'AUTH_BUSY'});
  assert.throws(()=>acquireForSam(run,{...opts,acquire:()=>{throw Object.assign(Error('test'),{code:'AUTH_BUSY'});}}),{code:'AUTH_BUSY'});
  assert.equal(owned,false);
});

test('only a direct MX S2 pymesmx trade-up defaults to the verified TV', () => {
  const args = ['sam','SAM-25027','--env=S2','--headed'];
  const run = plan(args, {});
  assert.equal(run.env.MX_EPP_QST_SKU, 'QN85QN85BAFXZX');
  assert.equal(run.env.MX_EPP_QST_PDP_URL, 'https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/p/QN85QN85BAFXZX');
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(plan(args, {MX_EPP_QST_SKU:'EXPLICIT'}).env.MX_EPP_QST_SKU, 'EXPLICIT');
  assert.equal(plan(args, {MX_EPP_QST_PDP_URL:'explicit'}).env.MX_EPP_QST_SKU, undefined);
  assert.equal(plan(['sam','SAM-25028','--env=S2'], {}).env.MX_EPP_QST_SKU, undefined);
  assert.equal(plan(['sam','SAM-25027','--env=S2','--list'], {}).env.MX_EPP_QST_SKU, undefined);
});

test('local S2 DST reserves the programme before launch and drops the market while waiting', () => {
  const { acquireForSam } = require('../../scripts/run-sam.cjs');
  const run = plan(['sam','SAM-25036','--env=S2','--suite=DST'], {MX_EPP_PROGRAM:'pymesmx'});
  const events = [];
  let attempts = 0;
  const opts = {
    acquire() {
      events.push('market');
      const release = () => events.push('release market');
      release.env = { AUTH_MARKET_LEASE:'market' };
      return release;
    },
    acquireEpp(config) {
      assert.equal(config.program, 'pymesmx');
      events.push('programme');
      if (++attempts === 1) throw Object.assign(Error('busy'), {code:'AUTH_BUSY', keepAlive:true});
      return {env:{AUTH_MARKET_LEASE:'other', EPP_LEASE_TOKEN:'programme'},release:()=>events.push('release programme')};
    },
    sleep:()=>events.push('wait'), log:()=>{},
  };
  const release = acquireForSam(run, opts);
  assert.deepEqual(release.env, {AUTH_MARKET_LEASE:'market', EPP_LEASE_TOKEN:'programme'});
  release();
  assert.deepEqual(events, ['market','programme','release market','wait','market','programme','release programme','release market']);
  events.length = 0;
  assert.throws(() => acquireForSam(run, {...opts, acquireEpp() {
    throw Object.assign(Error('busy'), {code:'AUTH_BUSY'});
  }}), {code:'AUTH_BUSY'});
  assert.deepEqual(events,['market','release market']);
});

test('individual results retain the requested browser mode, never environment or credentials', t => {
  const { writeLocalResult } = require('../../scripts/run-sam.cjs');
  const fs = require('node:fs');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'sam-mode-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const run = plan(['sam','SAM-24914','--env=S2','--manual-payment','--new-order'],{UNRELATED:'do-not-copy'});
  run.output = root;
  const file = path.join(root,'sam-run.json');
  writeLocalResult(run,1);
  assert.equal(fs.existsSync(file),false);
  fs.writeFileSync(path.join(root,'results.json'),'{}');
  writeLocalResult({...run,list:true},0);
  assert.equal(fs.existsSync(file),false);
  writeLocalResult(run,1);
  const raw = fs.readFileSync(file,'utf8');
  assert.ok(!raw.includes('do-not-copy') && !raw.includes(run.env.LOCAL_SAM_ORDER_RUN));
  const meta = JSON.parse(raw);
  assert.equal(meta.requestedMode,'headed');
  assert.equal(meta.manualPayment,true);
  assert.equal(meta.exitCode,1);
  assert.equal(meta.samId,'SAM-24914');
  assert.throws(()=>writeLocalResult(run,0),{code:'EEXIST'});
});

test('CO S2 Addi guest order can coexist with keep-alive, never another Addi or ordinary market owner', t => {
  const {acquireForSam} = require('../../scripts/run-sam.cjs');
  const {acquireMarketLease, registerLeaseProcess} = require('../../utils/authMarketLease.cjs');
  const fs = require('node:fs');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'addi-sam-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const env = {AUTH_COORDINATION_DIR:path.join(root,'leases')};
  const run = plan(['sam','SAM-24914','--env=S2','--new-order'],env);
  const opts = {acquire:(m,s,o)=>acquireMarketLease(m,s,{env,...o}),log:()=>{},waitMs:0};
  const maintenance = acquireMarketLease('co','S2',{env,purpose:'keepalive'});
  const active = acquireForSam(run,opts);
  const leave = registerLeaseProcess(active.env);
  assert.notEqual(active.env.AUTH_COORDINATION_DIR,env.AUTH_COORDINATION_DIR);
  assert.equal(path.dirname(active.env.AUTH_COORDINATION_DIR),root);
  assert.throws(()=>acquireForSam(run,opts),{code:'AUTH_BUSY'});
  maintenance();
  assert.throws(()=>acquireForSam(run,opts),{code:'AUTH_BUSY'});
  leave();
  active();
  const other = acquireMarketLease('co','S2',{env});
  assert.throws(()=>acquireForSam(run,opts),{code:'AUTH_BUSY'});
  other();
  const normal = acquireForSam(run,opts);
  assert.throws(()=>acquireMarketLease('co','S2',{env}),{code:'AUTH_BUSY'});
  normal();
});

for (const [market, id] of [['MX','SAM-24998'], ['MX','SAM-25003'], ['MX','SAM-25012'], ['CO','SAM-24921']])
test(market + ' S2 guest order ' + id + ' shares only with keep-alive and preserves the submission hold directory', t => {
  const { acquireForSam } = require('../../scripts/run-sam.cjs');
  const { acquireMarketLease } = require('../../utils/authMarketLease.cjs');
  const { submissionHold } = require('../../utils/qstSubmissionHold.cjs');
  const fs = require('node:fs');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'pickup-sam-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const env = { AUTH_COORDINATION_DIR:path.join(root,'leases'), ALLOW_PAYMENT_SUBMIT:'1', ALLOW_ORDER_SUBMIT:'1' };
  const run = plan(['sam',id,'--env=S2','--headed'], env);
  const otherRun = market === 'CO' ? plan(['sam',id,'--env=S2','--headed','--new-order'], env)
    : plan(['sam',id === 'SAM-25003' ? 'SAM-24998' : 'SAM-25003','--env=S2','--headed'], env);
  const opts = { acquire:(m,s,o) => acquireMarketLease(m,s,{env,...o}), log:() => {}, waitMs:0 };
  const maintenance = acquireMarketLease(market.toLowerCase(),'S2',{ env, purpose:'keepalive' });
  for (const extra of [{ CI:'1' }, { JENKINS_URL:'local' }, { AUTH_MARKET_LEASE:'unrelated' },
    { ALLOW_ORDER_SUBMIT:'0' }, { DST_DIRECT_ORDER_ID:'SAM-24997' }]) {
    assert.throws(() => acquireForSam({ ...run, env:{ ...run.env, ...extra } },opts), {code:'AUTH_BUSY'});
  }
  const active = acquireForSam(run, opts);
  assert.notEqual(active.env.AUTH_COORDINATION_DIR, env.AUTH_COORDINATION_DIR);
  assert.throws(() => acquireForSam(otherRun,opts), { code:'AUTH_BUSY' });
  const hold = submissionHold(market,'S2',run.id,active.env);
  hold.begin();
  assert.throws(() => submissionHold(market,'S2',run.id,env).assertClear(), /BLOCKED/);
  assert.throws(() => acquireForSam(run,opts), { code:'AUTH_BUSY' });
  maintenance();
  assert.throws(() => acquireForSam(run,opts), { code:'AUTH_BUSY' });
  active();
  const other = acquireMarketLease(market.toLowerCase(),'S2',{ env });
  assert.throws(() => acquireForSam(run,opts), { code:'AUTH_BUSY' });
  other();
});

test('DST individual order selection stays disabled for discovery, suites and incomplete gates', () => {
  const granted = {ALLOW_ORDER_SUBMIT:'1', ALLOW_PAYMENT_SUBMIT:'1', DST_ENVIRONMENT:'S2'};
  const selected = ['sam','SAM-24916'];
  for (const [args, env] of [
    [[...selected,'--list'], granted],
    [['dst','--market=co'], granted],
    [[...selected,'--env=S1'], granted],
    [selected, {...granted, DST_ENVIRONMENT:undefined}],
    [[...selected,'--env=S2'], {...granted, DST_ENVIRONMENT:'S1'}],
    [selected, {...granted, ALLOW_ORDER_SUBMIT:'0'}],
    [selected, {...granted, ALLOW_PAYMENT_SUBMIT:'0'}],
  ]) {
    const run = plan(args, env);
    assert.equal(run.env.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '0');
    assert.equal(run.env.DST_DIRECT_ORDER_ID, '');
  }
  const direct = plan(selected, granted);
  assert.equal(direct.suite, 'DST');
  assert.equal(direct.market, 'CO');
  assert.equal(direct.cases.length, 1);
  assert.equal(direct.env.ALLOW_ORDER_SUBMIT, '1');
  assert.equal(direct.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(direct.env.DST_DIRECT_ORDER_ID, 'SAM-24916');
  const cli = plan([...selected,'--env=S2'], {...granted,DST_ENVIRONMENT:undefined});
  assert.equal(cli.env.DST_DIRECT_ORDER_ID, 'SAM-24916');
});

test('one official owner and no implicit financial or profile write', () => {
  const args = ['sam', 'SAM-24914', '--pause-before-payment'];
  const run = plan(args, { MX_QST_TARGET_IDS: 'SAM-25002', P1_TARGET_IDS: 'SAM-25002', CO_AUTH_SLOT: 'second' });
  assert.equal(run.market, 'CO');
  assert.equal(run.store, 'BASE_STORE');
  assert.equal(run.env.CO_QST_TARGET_IDS, 'SAM-24914');
  assert.equal(run.env.MX_QST_TARGET_IDS, undefined);
  assert.equal(run.env.P1_TARGET_IDS, undefined);
  assert.equal(run.env.CO_AUTH_SLOT, undefined);
  assert.equal(run.env.ALLOW_PROFILE_WRITE, '0');
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(run.env.SAM_PAUSE_BEFORE_PAYMENT, 'SAM-24914');
  assert.ok(run.command.includes('--headed'));
  assert.ok(run.command.includes('--trace=off'));
  assert.notEqual(plan(args, {}).output, run.output);
  assert.equal(run.env.PLAYWRIGHT_JSON_OUTPUT_FILE, path.join(run.output, 'results.json'));
});

test('scope errors and ambiguous modes fail before launch', () => {
  for (const args of [
    ['qst'], ['dst', '--market=prod'], ['sam', 'SAM-24914', '--market=mx'],
    ['sam', 'SAM-24914', '--suite=dst'], ['sam', 'SAM-24914', '--store=epp'],
    ['sam', 'SAM-24914', '--env=prod'], ['sam', 'SAM-24914', '--debug', '--headless'],
    ['sam', 'SAM-24914', '--env=S1', '--pause-before-payment'],
    ['sam', 'SAM-24914', '--headed', '--headed'], ['sam', 'SAM-24914', '--grep=.*'],
    ['sam', 'SAM-25021', '--pause-before-payment'], ['sam', 'SAM-25006'],
    ['qst', '--market=co', '--pause-before-payment'], ['sam', 'SAM-24914', 'SAM-24912'],
  ]) assert.throws(() => parse(args), undefined, args.join(' '));
});

test('QST selects the whole local Base Store scope and preserves explicit gates', () => {
  const run = plan(['qst', '--market=mx'], { ALLOW_PAYMENT_SUBMIT: '1', PWDEBUG: '1' });
  assert.equal(run.cases.length, 29);
  assert.equal(run.env.MX_QST_HEADLESS, '1');
  assert.equal(run.env.PWDEBUG, undefined);
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.ok(run.command.includes('--workers=1'));
  assert.ok(run.command.includes('--retries=0'));
  assert.ok(plan(['sam', 'SAM-24914', '--debug'], {}).command.includes('--debug'));
});

test('EPP retains its isolated config and discovery cannot enable submit or pause', () => {
  const run = plan(['sam', 'SAM-25021', '--list', '--env=S1'], { ALLOW_PAYMENT_SUBMIT: '1', SAM_PAUSE_BEFORE_PAYMENT: 'SAM-24914' });
  assert.equal(run.store, 'EPP');
  assert.equal(run.env.ENVIRONMENT, 'S1');
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(run.env.SAM_PAUSE_BEFORE_PAYMENT, undefined);
  assert.ok(run.command.includes('--config=playwright.epp.config.js'));
  assert.ok(run.command.includes('--list'));
});

test('DST uses registered P2 only and forcibly disables payment', () => {
  const run = plan(['dst', '--market=co', '--headed'], { ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' });
  assert.ok(run.cases.length > 0);
  assert.ok(run.cases.every(row => row.market === 'CO' && row.priority === 'P2' && row.store === 'BASE_STORE'));
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '0');
  assert.ok(run.command.includes('--headed'));
});

test('manual payment during pause halts automation and removes observer', async () => {
  const page = new EventEmitter();
  const env = { SAM_PAUSE_BEFORE_PAYMENT: 'SAM-24914', BROWSER_MODE: 'headed' };
  page.url = () => 'https://stg2.shop.samsung.com/co/checkout/one';
  page.pause = async () => page.emit('request', { method: () => 'POST', url: () => 'https://example.invalid/submitOrder?lang=es' });
  await assert.rejects(beforePayment(page, env), /RECONCILE/);
  assert.equal(page.listenerCount('request'), 0);
  page.url = () => 'https://example.invalid/co/checkout/one';
  await assert.rejects(beforePayment(page, env), /OUTSIDE_CHECKOUT/);
});

test('a successful process exit cannot hide skipped, missing or duplicate cases', () => {
  const run = parse(['sam', 'SAM-24914']);
  const spec = status => ({ title: 'SAM-24914 @qst', tests: [{ results: [{ status }] }] });
  assert.equal(verifyResults(run, { suites: [{ specs: [spec('passed')] }] }), 0);
  assert.equal(verifyResults(run, { specs: [spec('skipped')] }), 1);
  assert.throws(() => verifyResults(run, {}), /MISMATCH/);
  assert.throws(() => verifyResults(run, { specs: [spec('passed'), spec('passed')] }), /MISMATCH/);
});

test('only a local keep-alive may defer a SAM before launch', () => {
  const {acquireForSam} = require('../../scripts/run-sam.cjs');
  const run = {market:'CO', environment:'S2', env:{}};
  let ms = 0, calls = 0, messages = 0;
  const release = () => {};
  const busy = Object.assign(new Error('busy'), {code:'AUTH_BUSY',keepAlive:true});
  const opts = {acquire:()=>{ if (++calls < 3) throw busy; return release; },
    now:()=>ms, sleep:n=>{ms+=n;}, log:()=>messages++};
  assert.equal(acquireForSam(run,opts),release);
  assert.equal(ms,10000);
  assert.equal(messages,1);
  for (const env of [{CI:'1'},{JENKINS_URL:'ci'}])
    assert.throws(()=>acquireForSam({...run,env},{...opts,acquire:()=>{throw busy;}}),/busy/);
  assert.throws(()=>acquireForSam(run,{...opts,acquire:()=>{throw Object.assign(Error('other owner'),{code:'AUTH_BUSY'});}}),/other owner/);
  assert.equal(ms,10000);
  assert.throws(()=>acquireForSam(run,{...opts,waitMs:6000,acquire:()=>{throw busy;}}),/busy/);
  assert.equal(ms,16000);
});

test('CL PDP Trade-in is private and uses the exclusive CL lease only for a direct S2 execution', () => {
  const { acquireForSam } = require('../../scripts/run-sam.cjs');
  const id = 'SAM-24800';
  const run = plan(['sam', id, '--env=S2'], { PW_VIDEO: '1', PW_TRACE: '1' });
  assert.equal(run.cases[0].spec, 'tests/markets/cl/dst/base-store/pdp-trade.spec.js');
  assert.equal(run.env.DST_DIRECT_TRADE_ID, id);
  assert.equal(run.env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
  assert.equal(run.env.PW_TRACE, '0');
  assert.equal(run.env.PW_VIDEO, '0');
  assert.ok(run.command.includes('--trace=off'));
  const lock = () => {};
  assert.equal(acquireForSam(run, { acquire(market, environment, options) {
    assert.deepEqual([market, environment, options], ['cl', 'S2', undefined]);
    return lock;
  } }), lock);
  for (const flags of [[], ['--env=S2', '--list']]) {
    assert.equal(plan(['sam', id, ...flags], { DST_DIRECT_TRADE_ID: id }).env.DST_DIRECT_TRADE_ID, '');
  }
  assert.equal(plan(['dst','--market=cl','--env=S2'], { DST_DIRECT_TRADE_ID: id }).env.DST_DIRECT_TRADE_ID, '');
});

test('anonymous mobile, cart and public feed reads may overlap only maintenance, with one local guest owner', t => {
  const { acquireForSam } = require('../../scripts/run-sam.cjs');
  const { acquireMarketLease } = require('../../utils/authMarketLease.cjs');
  const fs = require('node:fs');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'guest-sam-'));
  t.after(() => fs.rmSync(root, { recursive:true, force:true }));
  const env = { AUTH_COORDINATION_DIR:path.join(root,'leases'), MX_QST_STICKY_IDENTITY:'guest',
    CO_QST_STICKY_IDENTITY:'guest', DST_PE_STICKY_IDENTITY:'guest' };
  const opts = { acquire:(m,s,o) => acquireMarketLease(m,s,{env,...o}), log:() => {}, waitMs:0 };
  for (const id of ['SAM-25016','SAM-24925','SAM-25078','SAM-24976','SAM-24888',
    'SAM-24799','SAM-25070','SAM-24979','SAM-24890','SAM-24834','SAM-24924',
    'SAM-25015','SAM-25107','SAM-24835','SAM-25108','SAM-24973','SAM-24978',
    'SAM-24783','SAM-24872','SAM-24961','SAM-25054']) {
    const run = plan(['sam',id,'--env=S2','--headless'], env);
    const market = run.market.toLowerCase();
    const maintenance = acquireMarketLease(market,'S2',{env,purpose:'keepalive'});
    const denied = change => assert.throws(() => acquireForSam({ ...run,...change },opts), {code:'AUTH_BUSY'});
    for (const key of ['CI','JENKINS_URL','BUILD_TAG','AUTH_MARKET_LEASE','ALLOW_PROFILE_WRITE',
      'ALLOW_ORDER_SUBMIT','ALLOW_PAYMENT_SUBMIT','ALLOW_REWARDS_REDEEM','ALLOW_CRONJOB_RUN','LOCAL_SAM_ORDER_RUN']) {
      denied({env:{...run.env,[key]:'1'}});
    }
    denied({cases:[...run.cases,...run.cases]});
    if (run.suite === 'QST') denied({env:{...run.env,[market.toUpperCase() + '_QST_STICKY_IDENTITY']:'registered'}});
    else if (run.cases[0].kind === 'shopping-feed') {
      denied({ cases:[{ ...run.cases[0], kind:'registered' }] });
      denied({ cases:[{ ...run.cases[0], spec:'other.spec.js' }] });
      denied({ id:'SAM-24989', cases:[{ ...run.cases[0],id:'SAM-24989' }] });
      denied({ suite:'QST' });
      denied({ store:'EPP' });
      denied({ env:{ ...run.env, DST_PRIORITY:'P1' } });
      denied({ env:{ ...run.env, DST_ENVIRONMENT:'S1' } });
      denied({ env:{ ...run.env, JENKINS_HOME:'ci' } });
      denied({ env:{ ...run.env, EPP_LEASE_TOKEN:'other' } });
      denied({ env:{ ...run.env, ['DST_' + run.market + '_GOOGLE_FEED_URL']:'override' } });
    } else if (id === 'SAM-25108') {
      for (const identity of ['registered', undefined]) denied({env:{...run.env,DST_PE_STICKY_IDENTITY:identity}});
    } else if (['SAM-24973','SAM-24978'].includes(id)) {
      if (id === 'SAM-24973') {
        denied({env:{...run.env,DST_MX_SUMMARY_IDENTITY:'registered'}});
        denied({env:{...run.env,DST_DIRECT_MX_SUMMARY_ID:id}});
      }
      denied({cases:[{...run.cases[0],kind:id === 'SAM-24973' ? 'promotion' : 'quick-win'}]});
      denied({store:'EPP'});
      denied({suite:'QST'});
      denied({id:'SAM-24989',cases:[{...run.cases[0],id:'SAM-24989'}]});
    } else if (['sticky','mobile-ui'].includes(run.cases[0].kind)) {
      denied({cases:[{...run.cases[0],kind:'registered'}]});
      denied({store:'EPP'});
    } else denied({cases:[{...run.cases[0],guestCart:false}]});
    const release = acquireForSam(run,opts);
    denied({});
    maintenance();
    denied({});
    release();
    const other = acquireMarketLease(market,'S2',{env});
    denied({});
    other();
  }
});
