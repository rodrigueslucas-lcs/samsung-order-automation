const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const eppConfig=require('../../config/markets/epp');
const source=fs.readFileSync('flows/smb/dstEppContext.js','utf8');
const resolve=vm.runInNewContext(source.slice(source.indexOf('export function dstEppConfiguration'),source.indexOf('export async function withDstEpp')).replace('export function','function')+'\ndstEppConfiguration;',{eppConfig,process:{env:{}},runtime:{getEppRuntimeData:()=>assert.fail('No real ignored fixtures in unit tests')}});
const env={ENVIRONMENT:'S2',CL_EPP_PROGRAM:'alianzas'};
const root=eppConfig.getEppConfig('CL',env).rootUrl.href;
test('DST EPP uses the existing approved programme product without changing programme or environment',()=>{
 const original={...env};
 const config=resolve('CL',env,c=>{assert.equal(c.program,'alianzas');assert.equal(c.environment,'S2');return{product:{sku:'SYNTHETIC',pdpUrl:root+'p/SYNTHETIC'}};});
 assert.equal(config.sku,'SYNTHETIC');assert.equal(config.pdpUrl.href,root+'p/SYNTHETIC');
 assert.equal(config.rootUrl.href,root);assert.equal(config.authSlot,'primary');assert.deepEqual(env,original);
});
test('explicit operator product overrides win and absent data cannot invent a product',()=>{
 const explicit={...env,CL_EPP_QST_SKU:'EXPLICIT',CL_EPP_QST_PDP_URL:root+'p/EXPLICIT'};
 assert.equal(resolve('CL',explicit,()=>({product:{sku:'IGNORED',pdpUrl:root+'p/IGNORED'}})).sku,'EXPLICIT');
 assert.equal(resolve('CL',env,()=>null).sku,null);
 assert.equal(resolve('CL',{...env,CL_EPP_QST_SKU:'EXPLICIT'},()=>({product:{sku:'IGNORED',pdpUrl:root+'p/IGNORED'}})).pdpUrl,null);
});
test('incomplete or cross-scope product fixtures fail closed without logging fixture contents',()=>{
 assert.throws(()=>resolve('CL',env,()=>({product:{pdpUrl:root+'p/SYNTHETIC'}})),/DST_EPP_PRODUCT_FIXTURE_INCOMPLETE/);
 for(const pdpUrl of ['https://www.samsung.com/cl/p/SYNTHETIC','https://stg2.shop.samsung.com/cl/multistore/other/other/p/SYNTHETIC','https://stg2.shop.samsung.com/pe/p/SYNTHETIC']){
  assert.throws(()=>resolve('CL',env,()=>({product:{sku:'SYNTHETIC',pdpUrl}})),/PDP must stay/);
 }
});
