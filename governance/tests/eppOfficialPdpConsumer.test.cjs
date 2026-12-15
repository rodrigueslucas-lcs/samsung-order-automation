const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const cases=[['MX','SAM-25021','SAM-25022','official-safe.spec.js'],['PE','SAM-25113','SAM-25114','official-safe.spec.js'],['CO','SAM-24930','SAM-24931','official-safe.spec.js'],['CL','SAM-24840','SAM-24841','official-p1.spec.js']];
test('missing official PLP stops the real shared flow before navigation or clearing a registered MX cart',async()=>{
 const source=fs.readFileSync('flows/eppStorefront.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
 const add=vm.runInNewContext(source+'\naddConfiguredEppProduct;',{URL});
 await assert.rejects(add({}, {market:'MX',environment:'S2',sku:'APPROVED',pdpUrl:new URL('https://stg2.shop.samsung.com/mx/multistore/qa/p/APPROVED')},{fromPlp:true}),/PLP is required/);
});
test('official EPP filters use their PLP and require the existing changed-products proof before reporting',async()=>{
 const source=fs.readFileSync('flows/eppStorefront.js','utf8');
 const wrapper=source.slice(source.indexOf('export async function validateEppFilters'),source.indexOf('export async function validateEppCheckout')).replace('export ','');
 const events=[];
 const validate=vm.runInNewContext(wrapper+'\nvalidateEppFilters;',{enforceEppQst:(bad,message)=>{if(bad)throw Error(message)},openEppStore:async(_p,c)=>events.push(c.entryUrl.href),business:{proveFilterEffect:async()=>events.push('selected-and-results-changed')},businessScreenshot:async()=>events.push('evidence')});
 await assert.rejects(validate({},{}),/approved EPP PLP/);assert.deepEqual(events,[]);
 const plpUrl=new URL('https://stg2.shop.samsung.com/mx/multistore/qa/catalog');
 await validate({},{plpUrl});assert.deepEqual(events,[plpUrl.href,'selected-and-results-changed','evidence']);
});
for(const [market,id]of [['MX','SAM-25020'],['CO','SAM-24929']])test(`${id} runs official PLP filters, not a PDP variant substitute`,async()=>{
 const callbacks=new Map(),calls=[];
 const test=(title,run)=>callbacks.set(title.match(/SAM-\d+/)?.[0],run);
 test.describe=(_,run)=>run();test.describe.configure=()=>{};test.step=(_,run)=>run();
 const config={market};
 const source=fs.readFileSync(`tests/markets/${market.toLowerCase()}/qst/epp/official-safe.spec.js`,'utf8').replace(/^import .*;\r?\n/gm,'');
 vm.runInNewContext(source,{test,eppConfigModule:{getEppConfig:()=>config},validateEppFilters:async(_p,c)=>calls.push(c),validateEppVariants:async()=>{throw Error('WRONG_PDP_JOURNEY')}});
 await callbacks.get(id)({page:{}});assert.deepEqual(calls,[config]);
});
for(const [market,id,cartId,file]of cases)test(`${id} official consumer requires PLP-to-configured-variant; cart setup retains its direct PDP contract`,async()=>{
 const callbacks=new Map(),calls=[];
 const test=(title,callback)=>callbacks.set(title.match(/SAM-\d+/)?.[0],callback);
 test.describe=(_,callback)=>callback();test.describe.configure=()=>{};test.setTimeout=()=>{};
 test.step=(_,run)=>run();test.skip=condition=>{if(condition)throw Error('UNEXPECTED_SKIP')};
 const cart={validateProductInCart:async()=>calls.push('validated')};
 const cfg={market,sku:'APPROVED',pdpUrl:new URL('https://stg2.shop.samsung.com/'+market.toLowerCase()+'/multistore/qa/p/APPROVED'),plpUrl:null};
 const context={test,eppConfigModule:{getEppConfig:()=>cfg},addConfiguredEppProduct:async(_page,_cfg,options)=>{
  calls.push(options.fromPlp===true?'PLP':'DIRECT');if(options.fromPlp&&!cfg.plpUrl)throw Error('OFFICIAL_PLP_REQUIRED');return cart;
 },validateEppCartUi:async()=>calls.push('cart-ui')};
 const source=fs.readFileSync(`tests/markets/${market.toLowerCase()}/qst/epp/${file}`,'utf8').replace(/^import .*;\r?\n/gm,'');
 vm.runInNewContext(source,context);
 await assert.rejects(callbacks.get(id)({page:{}}),/OFFICIAL_PLP_REQUIRED/);assert.deepEqual(calls,['PLP']);
 calls.length=0;cfg.plpUrl=new URL('https://stg2.shop.samsung.com/'+market.toLowerCase()+'/multistore/qa/catalog');
 await callbacks.get(id)({page:{}});assert.deepEqual(calls,['PLP','validated']);
 calls.length=0;await callbacks.get(cartId)({page:{}});assert.equal(calls[0],'DIRECT');assert.ok(calls.includes('cart-ui'));
});
