const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
const text=fs.readFileSync('flows/smb/dstCartQuantity.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/export (?=(?:async )?function)/g,'');
function fixture({market='CO',store='EPP',persist=true,removeStatus=200,deleted=true,uiEmpty=true,messages=true,initial=1,maximum='10',plusEnabled=true,quantityStatus=200,wrongQuantity=false}={}){
 const calls=[];let read=0,uiQuantity=initial,removed=false,ackDone=false;const entry=q=>({entryNumber:0,product:{code:'SOURCE'},quantity:q});
 const model=()=>{const number=read++;if(number===1||number===2){assert.equal(ackDone,true,'reload cannot precede native update acknowledgement');ackDone=false;}return{entries:number===0?[entry(initial)]:number===1?[entry(persist?initial+1:initial)]:number===2?[entry(initial)]:deleted?[]:[entry(initial)]}};
 function node(kind,count=1){return{kind,count,first(){return this},filter(){return this},or(){return this},locator(){return this},getByRole(role,options){if(kind==='main')return node('empty',uiEmpty?0:1);if(kind==='dialog')return node('confirm');if(role==='textbox')return node('quantity');return node(typeof options.name==='string'?options.name:'remove')},async getAttribute(name){assert.equal(name,'max');return maximum;},async isEnabled(){return plusEnabled;},async click(){calls.push(kind);if(kind==='+')uiQuantity++;if(kind==='-')uiQuantity--;if(kind==='confirm')removed=true}};}
 const page={getByRole:role=>node(role==='main'?'main':'dialog'),getByText:()=>node('message',1),waitForResponse:async predicate=>{
  const update=!calls.includes('remove');calls.push(update?'observe-native-update':'observe-native-delete');
  const wanted=read===1?initial+1:initial;
  const response=(origin,path,method=update?'PATCH':'DELETE')=>({request:()=>({method:()=>method,postDataJSON:()=>({quantity:wanted+(wrongQuantity?1:0)})}),url:()=>origin+path,ok:()=>(update?quantityStatus:removeStatus)===200,finished:async()=>{if(update){ackDone=true;calls.push('ack-native-update')}return null}});
  const site=store==='EPP'?'qa_program':market.toLowerCase();const path=`/tokocommercewebservices/v2/${site}/users/current/carts/current/entries/0`;
  assert.equal(predicate(response('https://foreign.example',path)),false);assert.equal(predicate(response('https://s2-smb-api-cdn.ecom-stg.samsung.com',path,'POST')),false);
  const r=response('https://s2-smb-api-cdn.ecom-stg.samsung.com',path);assert.equal(predicate(r),true);return r;
 }};
 const expect=value=>({toBe:v=>assert.equal(value,v),toHaveLength:n=>assert.equal(value.length,n),toHaveValue:async wanted=>assert.equal(String(uiQuantity),wanted),toHaveCount:async n=>assert.equal(value.count,n),async toBeVisible(){if(value.kind==='message')assert.equal(messages,true)},async toBeEnabled(){},async toBeHidden(){assert.equal(removed,true)}});
 const api=vm.runInNewContext(text+'\n({controlledQuantity,runCompleteQuantity});',{expect,URL,presentation:{findCartItemBySku:async()=>node('item')},refreshCommercialCart:async()=>model()});
 return{calls,api,run:()=>api.runCompleteQuantity(page,{sku:'SOURCE',waitForQuantityValue:async(n,wanted)=>assert.equal(uiQuantity,Number(wanted))},{environment:'S2',program:'qa_program'},{market,store,quantityMessages:market==='PE'&&store==='BASE_STORE'})};
}
for(const [market,store]of [['CO','BASE_STORE'],['PE','BASE_STORE'],['CL','BASE_STORE'],['PE','EPP'],['CO','EPP'],['CL','EPP']])test(`${market} ${store} native + and - persist, delete has one UI confirmation and accepted native response`,async()=>{const f=fixture({market,store});await f.run();assert.deepEqual(f.calls,['observe-native-update','+','ack-native-update','observe-native-update','-','ack-native-update','remove','observe-native-delete','confirm']);});
test('optimistic quantity, native rejection and residual backend or UI rows cannot pass or replay delete',async()=>{
 for(const options of [{persist:false},{removeStatus:403},{deleted:false},{uiEmpty:false}]){const f=fixture(options);await assert.rejects(f.run());assert.ok(f.calls.filter(x=>x==='confirm').length<=1);if(options.persist===false)assert.ok(!f.calls.includes('remove'));}
});
test('PE explicit success messages are mandatory and reaching a controlled quantity limit never mutates',async()=>{const f=fixture({market:'PE',store:'BASE_STORE',messages:false});await assert.rejects(f.run());assert.ok(!f.calls.includes('remove'));const atLimit=fixture({initial:10});await assert.rejects(atLimit.run(),/CAPACITY_REQUIRED/);assert.deepEqual(atLimit.calls,[]);});
test('mixed source, gift and invalid quantities are rejected before any UI action',()=>{const f=fixture();for(const entries of [[],[{product:{code:'OTHER'},quantity:1}],[{product:{code:'SOURCE'},quantity:0}],[{product:{code:'SOURCE'},quantity:1,giveAway:true}],[{product:{code:'SOURCE'},quantity:1},{product:{code:'OTHER'},quantity:1}]])assert.throws(()=>f.api.controlledQuantity({entries},'SOURCE'),/CLEAN_SINGLE_PRODUCT_REQUIRED/);});


test('PE quantity can isolate two controlled rows while retaining one distinct paid unit',()=>{
 const select=vm.runInNewContext(text+'\nquantitySource;');
 const context={market:'PE',store:'BASE_STORE',quantityMessages:true,retainedSku:'SECOND'};
 const unit={product:{code:'SECOND'},quantity:1}, source={product:{code:'FIRST'},quantity:2,entryNumber:3};
 assert.equal(select({entries:[unit,source]},'FIRST',context).entries[0],source);
 for (const entries of [[source],[source,unit,unit],[unit,unit],[source,{...unit,quantity:2}],[source,{...unit,giveAway:true}],[source,source]]) {
   assert.throws(()=>select({entries},'FIRST',context));
 }
 assert.throws(()=>select({entries:[source,unit]},'FIRST',{...context,market:'CL'}));
});

test('PE reload blocks the next mutation until both quantities and the action match the current cart', async () => {
 const { chromium, expect } = require('@playwright/test');
 const browser = await chromium.launch({ headless:true });
 try {
   const page = await browser.newPage();
   await page.setContent('<main><span>Subtotal</span><section><input aria-label="Quantity" value="1"></section><input id="target" value="1"><button disabled>-</button><div aria-busy="true"></div></main>');
   const presentation = { findCartItemBySku: async (_, sku) => { assert.equal(sku,'RETAINED'); return page.locator('section'); } };
   const ready = vm.runInNewContext(text+'\nwaitForPeQuantityControls;', { expect, presentation });
   let reached = false;
   const gate = ready(page, 'RETAINED', page.locator('#target'), 2, page.getByRole('button')).then(() => { reached = true; });
   await page.locator('[aria-busy]').evaluate(node => node.remove());
   await page.getByRole('button').evaluate(node => { node.disabled = false; });
   assert.equal(reached, false);
   await page.locator('#target').fill('2');
   await gate;
   assert.equal(reached, true);
 } finally { await browser.close(); }
});

test('observed MX and CO native removal dialogs require their exact title and confirmation, without touching another dialog',async()=>{
 const {chromium,expect}=require('@playwright/test');const browser=await chromium.launch({headless:true});
 try{const page=await browser.newPage();const select=vm.runInNewContext(text+'\nnativeQuantityRemovalDialog;');
 for(const [title,confirm]of [['Eliminar producto del carrito','Sí'],['¿Eliminar produto del carrito?','Sí, eliminar']]){
  await page.setContent(`<section ${confirm==='Sí'?'role="dialog"':''}><h2>${title}</h2><button>No</button><button>${confirm}</button></section><section role="dialog"><h2>Unrelated operation</h2><button>Sí</button></section>`);
  const dialog=select(page);await expect(dialog).toHaveCount(1);await expect(dialog.getByRole('button',{name:/^S[ií](?:,\s*eliminar)?$/i})).toHaveCount(1);
 }
 await page.setContent('<section role="dialog" aria-label="Eliminar del carrito"><h1>Eliminar del carrito</h1><p>Estás a punto de eliminar Galaxy Z Flip6. ¿Está seguro de que desea continuar?</p><button>No</button><button>Sí</button></section><section role="dialog" aria-label="Eliminar del carrito"><button>Sí</button></section>');
 await expect(select(page,'PE')).toHaveCount(1);
 await expect(select(page,'CO')).toHaveCount(0);
 await page.getByRole('button',{name:'No'}).evaluate(button=>button.remove());
 await expect(select(page,'PE')).toHaveCount(0);
 }finally{await browser.close();}
});


test('observed CO native maximum accepts quantity 35; real capacity and disabled plus still stop before mutation',async()=>{const f=fixture({market:'CO',store:'BASE_STORE',initial:35,maximum:'1000'});await f.run();assert.deepEqual(f.calls,['observe-native-update','+','ack-native-update','observe-native-update','-','ack-native-update','remove','observe-native-delete','confirm']);for(const options of [{initial:35,maximum:'35'},{maximum:null,plusEnabled:false},{maximum:'invalid'},{maximum:String(Number.MAX_SAFE_INTEGER+1)}]){const x=fixture(options);await assert.rejects(x.run(),/CAPACITY/);assert.deepEqual(x.calls,[]);}});


test('quantity writes must acknowledge the exact requested value before any reload or removal',async()=>{for(const options of [{quantityStatus:403},{wrongQuantity:true}]){const f=fixture(options);await assert.rejects(f.run(),/NATIVE_UPDATE_REJECTED|NATIVE_REQUEST_MISMATCH/);assert.ok(!f.calls.includes('remove'));assert.equal(f.calls.filter(x=>x==='+').length,1);}});
