const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function guardedFlow() {
  const source = fs.readFileSync('flows/smb/preQaBcCart.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace('export async function', 'async function');
  return vm.runInNewContext(`${source}\naddProductFromPreQaBc;`, {
    URL, chromium: { connectOverCDP() { assert.fail('Rejected BC selection must not open a browser'); } },
  });
}

test('classic PDP mode is explicitly boolean and cannot change another market before browser access', async()=>{
 const run=guardedFlow();
 for(const options of [{market:'co',pdpBuyingTool:true},{market:'cl',pdpBuyingTool:true},{market:'mx',pdpBuyingTool:'true'}]){
  await assert.rejects(run({sku:'SM-QATEST',plpPath:'/mx/smartphones/all-smartphones/',...options}),/Classic BC PDP mode requires MX/);
 }
});

test('BC refuses Production, foreign markets and insecure URLs before opening any browser', async () => {
  const addProductFromPreQaBc = guardedFlow();
  for (const plpPath of ['https://www.samsung.com/co/refrigerators/', 'https://p6-pre-qa2.samsung.com/pe/refrigerators/', 'http://p6-pre-qa2.samsung.com/co/refrigerators/']) {
    await assert.rejects(addProductFromPreQaBc({ market: 'co', sku: 'RF32CG5910B1CO', plpPath }), /authenticated PreQA origin/);
  }
});

test('BC rejects malformed market and model selections before any CDP connection', async () => {
  const addProductFromPreQaBc = guardedFlow();
  for (const overrides of [{ market: '../co' }, { sku: 'invalid"model' }]) {
    await assert.rejects(addProductFromPreQaBc({ market: 'co', sku: 'RF32CG5910B1CO', plpPath: '/co/refrigerators/', ...overrides }), /Invalid BC market or model/);
  }
});

function lifecycleFixture({ traceFailure = false, startFailure = false, hooks = true } = {}) {
  const events = [], businessError = new Error('synthetic BC prerequisite'), archiveError = new Error('synthetic archive failure');
  const page = { bringToFront: async()=>events.push('front'), route: async()=>events.push('bc-route'), getByRole:()=>({}), url:()=> 'https://p6-pre-qa2.samsung.com/mx/', screenshot:async()=>Buffer.alloc(0), close:async()=>events.push('page-close') };
  const context={newPage:async()=>page};
  const browser={contexts:()=>[context],close:async()=>events.push('disconnect')};
  const source=fs.readFileSync('flows/smb/preQaBcCart.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export async function','async function');
  const run=vm.runInNewContext(source+'\naddProductFromPreQaBc;',{URL,process:{env:{}},chromium:{connectOverCDP:async()=>browser},test:{step:async()=>{events.push('business');throw businessError;}}});
  const options={market:'mx',sku:'SM-QATEST',plpPath:'/mx/smartphones/all-smartphones/',testInfo:{attach:async()=>events.push('screenshot')}};
  if(hooks)Object.assign(options,{startTrace:async()=>{events.push('trace-start');if(startFailure)throw archiveError;return async()=>{events.push('trace-stop');if(traceFailure)throw archiveError;};},preparePage:async()=>{events.push('prepare');return async()=>events.push('guard-dispose');}});
  return{events,businessError,archiveError,run:()=>run(options)};
}

test('optional DST hooks finish the real trace and remove only owned guards before page close/CDP disconnect',async()=>{
 const f=lifecycleFixture();await assert.rejects(f.run(),e=>e===f.businessError);
 for(const [a,b] of [['trace-start','prepare'],['bc-route','prepare'],['prepare','business'],['trace-stop','guard-dispose'],['guard-dispose','page-close'],['page-close','disconnect']])assert.ok(f.events.indexOf(a)<f.events.indexOf(b),a+' before '+b);
});
test('trace failure retains the original BC failure and still releases owned resources',async()=>{
 const f=lifecycleFixture({traceFailure:true});await assert.rejects(f.run(),e=>e.name==='AggregateError'&&e.errors[0]===f.businessError&&e.errors[1]===f.archiveError);
 assert.deepEqual(f.events.slice(-3),['guard-dispose','page-close','disconnect']);
});
test('failed trace startup cannot leak its new page; QST default needs no DST hooks',async()=>{
 const f=lifecycleFixture({startFailure:true});await assert.rejects(f.run(),e=>e===f.archiveError);assert.ok(!f.events.includes('business'));assert.deepEqual(f.events.slice(-2),['page-close','disconnect']);
 const q=lifecycleFixture({hooks:false});await assert.rejects(q.run(),e=>e===q.businessError);assert.ok(!q.events.includes('trace-start'));assert.deepEqual(q.events.slice(-2),['page-close','disconnect']);
});
