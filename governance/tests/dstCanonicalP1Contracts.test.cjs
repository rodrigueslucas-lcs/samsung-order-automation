const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const source=fs.readFileSync('flows/smb/dstGuestSave.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
function fixture({market='MX',saveCount=0,lookup=200,deliveryVisible=true}={}){
 const calls=[];const shipping={visible:deliveryVisible,getByRole(role,{name}){assert.equal(role,'checkbox');assert.ok(name.test(market==='MX'?'Guardar dirección en Mi cuenta':'Guardar datos de envío en Mi cuenta'));return{filter(){return{count:saveCount}}}}};
 const page={url:()=>`https://stg2.shop.samsung.com/${market.toLowerCase()}/checkout/one?step=CHECKOUT_STEP_DELIVERY`,locator:selector=>{assert.equal(selector,'[data-activestepname="CHECKOUT_STEP_DELIVERY"]');return shipping;}};
 const expect=value=>({toBe:x=>assert.equal(value,x),async toBeVisible(){assert.equal(value.visible,true);},toHaveCount:async x=>assert.equal(value.count,x),toHaveURL:async re=>assert.match(value.url(),re)});
 const api=vm.runInNewContext(source+'\n({proveGuestSaveAbsent,runGuestSaveCase})',{expect,reachMxGuestDelivery:async()=>{calls.push('mx-delivery');return{checkout:{fillDelivery:async()=>{calls.push('valid-address');return{lookupStatus:lookup}}}};},reachPeGuestDelivery:async()=>calls.push('pe-delivery'),withDstGuestScenario:async(b,i,m,id,run)=>{calls.push('guarded-anonymous-context');return run(page,{})},evidence:{recordBusinessEvidence:()=>calls.push('evidence')}});
 return{calls,run:()=>api.runGuestSaveCase({}, {},market,market==='MX'?'SAM-24995':'SAM-25088'),api,page};
}
for(const market of ['MX','PE'])test(`${market} guest Save requires actual Delivery and absence of its native option`,async()=>{const f=fixture({market});await f.run();assert.deepEqual(f.calls,['guarded-anonymous-context',`${market.toLowerCase()}-delivery`,...(market==='MX'?['valid-address']:[]),'evidence']);for(const options of [{saveCount:1},{deliveryVisible:false}])await assert.rejects(fixture({market,...options}).run());});
test('invalid MX postcode lookup cannot count as proving Save absence after a valid address',async()=>{const f=fixture({lookup:500});await assert.rejects(f.run());assert.ok(!f.calls.includes('evidence'));});
test('unreviewed guest SAM cannot allocate a guest context',async()=>{const f=fixture();await assert.rejects(f.api.runGuestSaveCase({}, {},'MX','SAM-25045'),/SCOPE_NOT_REVIEWED/);assert.deepEqual(f.calls,[]);});
const contactSource=fs.readFileSync('flows/smb/dstMxEppContact.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
test('MX EPP Contact delegates to the mandatory native contract and needs a real same-execution Delivery transition',async()=>{
 for(const mode of ['ok','missing-fixture','no-transition']){
 let stage='CONTACT_INFO';const calls=[];const page={url:()=>`https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/checkout/one?step=CHECKOUT_STEP_${stage}`};
 const run=vm.runInNewContext(contactSource+'\nrunMxEppContactCase',{expect:p=>({toHaveURL:async re=>assert.match(p.url(),re)}),withDstEpp:async(b,i,m,id,fn)=>{assert.equal(m,'MX');assert.equal(id,'SAM-25034');return fn({page,config:{},addCart:async()=>{calls.push('add');return{proceedToAuthenticatedCheckout:async()=>calls.push('checkout')}}})},runtime:{getEppContact:()=>mode==='missing-fixture'?null:{synthetic:true}},business:{proveCheckout:async()=>calls.push('identity'),completeContact:async()=>{calls.push('mandatory-contact');if(mode!=='no-transition')stage='DELIVERY'},assertStoreRoute:()=>calls.push('same-programme')}});
 if(mode==='ok'){await run({},{});assert.deepEqual(calls,['add','checkout','identity','mandatory-contact','same-programme']);}else{await assert.rejects(run({},{}));if(mode==='missing-fixture')assert.deepEqual(calls,[]);else assert.ok(!calls.includes('same-programme'));}
 }
});
