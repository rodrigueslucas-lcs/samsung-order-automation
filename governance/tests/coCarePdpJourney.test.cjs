const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const config={market:'CO',environment:'S2',sku:'SM-A346MLVELTC',scPlusPlanSku:'P-GT-NCXCS0HV'};
function fixture({addFails=false,serviceFails=false}={}){
 const calls=[];
 const run=vm.runInNewContext(fs.readFileSync('flows/co/carePdpJourney.cjs','utf8'),{require(name){
  if(name==='../../utils/desktopViewport.cjs')return require('../../utils/desktopViewport.cjs');
  if(name==='@playwright/test')return {test:{step:async(_,fn)=>fn()}};
  assert.equal(name,'../smb/cartServices.cjs');
  return {serviceScope(){},runCoCareJourney:async()=>{calls.push('service');if(serviceFails)throw Error('SERVICE_FAILED');return{persisted:true,removed:true};}};
 },module:{exports:{}}});
 const browser={newContext:async options=>{assert.equal(options.storageState.cookies.length,0);assert.equal(options.storageState.origins.length,0);calls.push('fresh-guest');return{newPage:async()=>({}),close:async()=>calls.push('close')};}};
 return{calls,run:cfg=>run.runCoCarePdpCartJourney(browser,cfg||config,{addProduct:async()=>{calls.push('pdp');if(addFails)throw Error('PDP_FAILED');}})};
}
test('approved SC+ equivalence uses a fresh guest PDP-to-cart journey and reports the deviation explicitly',async()=>{const f=fixture(),p=await f.run();assert.equal(p.operatorApprovedEquivalence,true);assert.equal(p.officialPdpServiceOriginProven,false);assert.equal(p.formalHomologation,false);assert.equal(p.persisted,true);assert.deepEqual(f.calls,['fresh-guest','pdp','service','close']);});
test('failed PDP add cannot apply a service or declare equivalence PASS',async()=>{const f=fixture({addFails:true});await assert.rejects(f.run(),/PDP_FAILED/);assert.deepEqual(f.calls,['fresh-guest','pdp','close']);});
test('service failure closes the owned context and preserves the failure',async()=>{const f=fixture({serviceFails:true});await assert.rejects(f.run(),/SERVICE_FAILED/);assert.equal(f.calls.at(-1),'close');});
test('unapproved market, environment, product or plan stop before browser creation',async()=>{for(const change of [{market:'CL'},{environment:'S1'},{sku:'OTHER'},{scPlusPlanSku:'OTHER'}]){const f=fixture();await assert.rejects(f.run({...config,...change}),/APPROVED/);assert.deepEqual(f.calls,[]);}});
