const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const source=fs.readFileSync('flows/cl/qstFlows.js','utf8');
test('native PREVENTA is accepted only through an explicit buying-action policy; normal-sale default stays unchanged',async()=>{
 const snippet=source.slice(source.indexOf('async function waitForClPdpHydration'),source.indexOf('export async function addConfiguredProductToClCart'));
 let reloads=0;const page={url:()=> 'https://stg2.shop.samsung.com/cl/p/SM-QATEST',reload:async()=>reloads++,getByRole(){return{getByRole(role,{name}){return{filter(){return this},first(){return this},waitFor:async()=>{if(!name.test('PREVENTA'))throw Error('normal Add absent')}}},innerText:async()=> 'Synthetic PREVENTA PDP'}}};
 const wait=vm.runInNewContext(snippet+'\nwaitForClPdpHydration;',{console:{log(){} }});
 await assert.rejects(wait(page,{sku:'SM-QATEST'}),/RECOVERY_EXHAUSTED/);assert.equal(reloads,1);
 reloads=0;await wait(page,{sku:'SM-QATEST',addButtonName:/^PREVENTA$/i});assert.equal(reloads,0);
});
function productFixture(){const calls=[];const cfg={environment:'S2',baseUrl:new URL('https://stg2.shop.samsung.com/cl/'),pdpUrl:new URL('https://stg2.shop.samsung.com/cl/p/SM-QATEST'),cartUrl:new URL('https://stg2.shop.samsung.com/cl/cart'),sku:'SM-QATEST'};
 const body=source.slice(source.indexOf('export async function addConfiguredProductToClCart')).replace('export async function','async function');
 const add=vm.runInNewContext(body+'\naddConfiguredProductToClCart;',{URL,Buffer,test:{step:async(name,run)=>run(),info:()=>({attach:async()=>{}})},resolveProduct:async(p,c)=>({sku:c.sku,pdpUrl:c.pdpUrl}),installBusinessNetworkEvidence(){},recordBusinessEvidence(){},bootstrapClStorefront:async()=>{},ProductPage:class{constructor(p,o){assert.equal(o.sku,cfg.sku);}async addConfiguredPdpToCart(options){calls.push(options.addButtonName);await options.configureProduct();}},waitForClPdpHydration:async(p,o)=>calls.push(o.addButtonName),attachNetworkEvidence:async()=>{},CartPage:class{constructor(p,o){this.sku=o.sku;}}});
 return{cfg,calls,add:options=>add({url:()=> 'about:blank',waitForResponse:()=>Promise.resolve(null)},cfg,options)};
}
test('CL Cart keeps the exact configured SKU and passes the same reviewed action to hydration and Add',async()=>{
 const normal=productFixture();assert.equal((await normal.add()).sku,normal.cfg.sku);assert.equal(normal.calls[0].test('PREVENTA'),false);
 const preorder=productFixture();assert.equal((await preorder.add({allowPreorder:true})).sku,preorder.cfg.sku);assert.equal(preorder.calls.length,2);assert.equal(preorder.calls[0],preorder.calls[1]);assert.ok(preorder.calls[0].test('PREVENTA'));assert.equal(preorder.calls[0].test('Place Order'),false);
});
test('unsupported environment/host or implicit preorder flag cannot start a product mutation',async()=>{
 for(const option of ['yes',1]){const f=productFixture();await assert.rejects(f.add({allowPreorder:option}),/POLICY_MUST_BE_EXPLICIT/);assert.deepEqual(f.calls,[]);}
 for(const edit of [cfg=>cfg.environment='S1',cfg=>cfg.baseUrl=new URL('https://www.samsung.com/cl/'),cfg=>cfg.pdpUrl=new URL('https://stg2.shop.samsung.com/co/p/SM-QATEST')]){const f=productFixture();edit(f.cfg);await assert.rejects(f.add({allowPreorder:true}),/SCOPE_NOT_APPROVED/);assert.deepEqual(f.calls,[]);}
});
test('DST opt-in comes only from the reviewed CL registry row, not an arbitrary scenario object',()=>{
 const rows=require('../dst-static-expansion.json').cases.filter(r=>r.allowClPreorder);assert.deepEqual(rows.map(r=>r.id).sort(),['SAM-24792','SAM-24794','SAM-24809','SAM-24812','SAM-24813','SAM-24814','SAM-24816','SAM-24819','SAM-24820','SAM-24835']);assert.ok(rows.every(r=>r.market==='CL'&&r.store==='BASE_STORE'));
});
test('CL S2 requires the selected SKU and a stable sold-out message before ending a PDP wait', async () => {
  const snippet = source.slice(source.indexOf('async function waitForClPdpHydration'), source.indexOf('export async function addConfiguredProductToClCart'));
  const wait = vm.runInNewContext(snippet + '\nwaitForClPdpHydration;', { console: { log() {} } });
  const sku = 'QN43Q65DAGXZS';
  const notice = 'Obtenga alertas de stock\n' + sku + ' Elige tu color Gray Agotado. Obtenga alerta de existencias para recibir notificación cuando vuelva a estar en stock.';
  let reloads = 0, reads = 0, attempts = 0;
  const add = {
    filter() { return this; }, first() { return this; },
    async waitFor() { attempts++; throw Error('no buy button'); },
  };
  const main = { getByRole: () => add, innerText: async () => { reads++; return notice; } };
  const page = { url: () => 'https://stg2.shop.samsung.com/cl/p/' + sku, getByRole: () => main, reload: async () => reloads++ };
  await assert.rejects(wait(page, { sku }), /CL_PDP_OUT_OF_STOCK/);
  assert.equal(reads, 2);
  assert.equal(reloads, 0);
  main.innerText = async () => notice.replace(sku, 'OTHER');
  await assert.rejects(wait(page, { sku }), /RECOVERY_EXHAUSTED/);
  assert.equal(reloads, 1);
  attempts = 0;
  main.innerText = async () => notice;
  add.waitFor = async () => { if (++attempts === 1) throw Error('loading'); };
  await wait(page, { sku });
  assert.equal(attempts, 2);
});
