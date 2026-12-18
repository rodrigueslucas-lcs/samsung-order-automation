const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { plan } = require('../../utils/samRunner.cjs');
const guards = require('../../utils/destructiveGuards');
const id = 'SAM-25104';
const argv = ['sam', id, '--env=S2', '--new-order'];
const info = { title:id + ' Order Process', retry:0, repeatEachIndex:0 };
const code = fs.readFileSync('flows/pe/qstOrderProcess.js','utf8')
  .replace(/^import .*;\r?$/gm,'').replace('export async','async');

function scenario(change={}, reject=false) {
  const env = { ...plan(argv, {}).env, ...change };
  const events = [];
  const browser = { newContext: async options => {
    assert.equal(options.storageState.cookies.length,0);
    assert.equal(options.storageState.origins.length,0);
    return { newPage:async()=>({}), close:async()=>events.push('closed') };
  }};
  const run = vm.runInNewContext(code+'\nverifyPeOrderProcess', {
    process:{env}, desktop:{desktopOptions:()=>({})},
    guards:{requireOptIn:(key, action)=>guards.requireOptIn(key,action,env),
      requirePaymentSubmitOptIn:()=>guards.requirePaymentSubmitOptIn(env)},
    pe:{getPeConfirmationConfig:()=>({environment:'S2',baseUrl:new URL('https://stg2.shop.samsung.com/pe/')})},
    withShippingCheck:async (b,i,auth,start)=>{
      events.push('admin');
      if(reject) throw Error('login rejected');
      await start(async()=>events.push('status'));
    },
    verifyPeHomeOrder:async (page,cfg,i,key,verify)=>{
      assert.equal(key,id);
      events.push('order');
      await verify();
    },
  });
  return { run:(details=info)=>run(browser,details,{}), events };
}

test('PE order process requires the explicit staging gates and a single attempt', async()=>{
  for (const change of [{ALLOW_ORDER_SUBMIT:'0'},{ALLOW_PAYMENT_SUBMIT:'0'},
    {PE_QST_ENVIRONMENT:'S1'},{TEST_MARKET:'CO'},{TEST_STORE:'EPP'},{TEST_SUITE:'DST'}]) {
    const fixture=scenario(change);
    await assert.rejects(fixture.run());
    assert.deepEqual(fixture.events,[]);
  }
  const fixture=scenario();
  await assert.rejects(fixture.run({...info,retry:1}));
  await assert.rejects(fixture.run({...info,repeatEachIndex:1}));
  assert.deepEqual(fixture.events,[]);
});

test('PE order process verifies BO first and does not create an order when login fails',async()=>{
  const denied=scenario({},true);
  await assert.rejects(denied.run(),/login rejected/);
  assert.deepEqual(denied.events,['admin']);
  const success=scenario();
  await success.run();
  assert.deepEqual(success.events,['admin','order','status','closed']);
});
