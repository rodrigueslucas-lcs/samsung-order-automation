const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
function fixture(market,environment){const calls=[];const cfg={environment,baseUrl:new URL(`https://${environment==='S2'?'stg2':'stg'}.shop.samsung.com/${market.toLowerCase()}/`)};const auth={hasAuthState:()=>true,requireAuthState:()=> 'synthetic-state',applyAuthSessionStorage:async()=>{}};
 const page={keyboard:{press:async()=>{}},mouse:{move:async()=>{}}};const context={route:async()=>{},newPage:async()=>page,close:async()=>calls.push('closed')};const add=async(...args)=>calls.push(args);
 const source=fs.readFileSync('flows/smb/dstQuickWins.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
 const run=vm.runInNewContext(source+'\nassertDstCommerceAvailable=async()=>{};validateDstRegisteredIdentity=async()=>{};withDstRegistered;',{URL,devices:{},desktopViewport:require('../../utils/desktopViewport.cjs'),expect:v=>({toEqual:x=>assert.deepEqual(Array.from(v),Array.from(x))}),mxConfig:{getMxConfig:()=>cfg},peConfig:{getPeQstConfig:()=>cfg},coConfig:{getCoQstConfig:()=>cfg},clConfig:{getClQstConfig:()=>cfg},mxAuth:auth,peAuth:{getPeAuthState:()=>auth},coAuth:{getCoAuthState:()=>auth},clAuth:{getClAuthState:()=>auth},prepareMxQstCart:add,addConfiguredProductToPeCart:add,addConfiguredProductToCoCart:add,addConfiguredProductToClCart:add,coReminder:{installCoNotificationReminder:async()=>{}},observeCart:()=>({stop(){}}),evidence:{recordBusinessEvidence(){}}});
 return{calls,run:options=>run({newContext:async()=>context},{},market,'SYNTHETIC',async({addCart})=>addCart(),options)};
}
test('reviewed CL S2 opt-in reaches only its existing cart helper; S1/defaults keep normal-sale actions',async()=>{
 for(const [market,env,policy,expectedArgs]of [['CL','S2',true,3],['CL','S1',true,2],['CL','S2',false,2],['MX','S2',false,2]]){
  const f=fixture(market,env);await f.run({allowClPreorder:policy});assert.equal(f.calls[0].length,expectedArgs);if(expectedArgs===3)assert.equal(f.calls[0][2].allowPreorder,true);assert.equal(f.calls.at(-1),'closed');
 }
});
test('another market or implicit preorder policy is rejected before allocating a cart context',async()=>{
 for(const [market,flag]of [['MX',true],['CO',true],['CL','yes']]){const f=fixture(market,'S2');await assert.rejects(f.run({allowClPreorder:flag}),/SCOPE_NOT_REVIEWED/);assert.deepEqual(f.calls,[]);}
});
