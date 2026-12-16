const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('@playwright/test');
const recycle=require('../../flows/cl/recycleFlows.cjs');
const cfg={market:'CL',environment:'S2',sku:recycle.APPROVED_SKU,cartUrl:'https://stg2.shop.samsung.com/cl/cart'};
test('Recycle limits the approved product and staging lane before any browser action',async()=>{
 recycle.assertRecycleScope(cfg);
 for(const patch of [{market:'PE'},{environment:'S1'},{sku:'OTHER'},{cartUrl:'https://www.samsung.com/cl/cart'},{cartUrl:'https://stg2.shop.samsung.com/cl/multistore/cart'}])assert.throws(()=>recycle.assertRecycleScope({...cfg,...patch}),/APPROVED_S2/);
 for(const entries of [[],[{product:{code:cfg.sku},quantity:2}],[{product:{code:cfg.sku},quantity:1,selectedAddedServices:[{}]}]])await assert.rejects(recycle.prepareClRecycleConfirmation({},cfg,{read:async()=>({entries})}),/SINGLE_APPROVED|RECONCILIATION/);
});
test('Native model response correlation rejects another SKU, provider, method and origin',()=>{
 const url='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/tradeIn/services/filterDevices?mainProductCode='+cfg.sku+'&provider=PRODUCT-CL&brand';
 const response=(u=url,method='GET')=>({url:()=>u,request:()=>({method:()=>method})});
 assert.equal(recycle.filterResponse(response(),'brand'),true);
 for(const [u,m]of [[url.replace(cfg.sku,'OTHER'),'GET'],[url.replace('PRODUCT-CL','OTHER'),'GET'],[url.replace('s2-smb-api-cdn','s1-smb-api-cdn'),'GET'],[url,'POST']])assert.equal(recycle.filterResponse(response(u,m),'brand'),false);
});
test('Native notebook wizard reaches serial gate without applying a service or inventing a refund',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();
  let valued=false;
  await page.route('https://s2-smb-api-cdn.ecom-stg.samsung.com/**',async r=>{
   if(r.request().method()!=='POST')return r.fulfill({json:[]});
   await new Promise(resolve=>setTimeout(resolve,200));
   valued=true;
   return r.fulfill({json:{product:{code:'T-DEFAULT-TRADEIN'},result:{code:'cl-grade-a',errorMessages:[]}}});
  });
  await page.setContent(`<main><button data-an-la="add service:trade-in" onclick="show(0)">Agregar Recicla y Ahorra</button></main><section role="dialog" hidden></section><script>
   const d=document.querySelector('section'),api='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/tradeIn/services/filterDevices?mainProductCode=SM-S918BZKILTL&provider=PRODUCT-CL&';
   function show(n){d.hidden=false;d.innerHTML=[
    '<h1>¿Cómo funciona Recicla y Ahorra?</h1><button onclick="show(1)">Continuar</button>',
    '<h1>Evalúa tu dispositivo</h1><button onclick="this.nextElementSibling.disabled=false">SI</button><button disabled onclick="show(2)">Continuar</button>',
    '<mat-radio-button data-an-la="trade-in:select device:NOTEBOOK"><input type="radio" checked></mat-radio-button><span onclick="load(&#39;brand&#39;,3)">Samsung</span>',
    '<span onclick="load(&#39;model&#39;,4)">Galaxy Book 3 Ultra 16&quot;</span>',
    '<span onclick="this.nextElementSibling.disabled=false">Otro GB</span><button disabled onclick="assess()">Continuar</button>',
    '<h1>¡Casi listo! Confirma Recicla y Ahorra</h1><p>Samsung | Galaxy Book 3 Ultra 16&quot; | Otro GB</p><input placeholder="Número de Serie" minlength="8" maxlength="15" required><input type="checkbox"><p>pagarás el precio total de tu nuevo producto</p><button disabled onclick="window.wrong=true">Agregar</button>'
   ][n]}
   function assess(){show(5);fetch('https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/carts/current/assessment/TRADE_IN/json',{method:'POST'})}
   async function load(step,n){await fetch(api+step);show(n)}
  </script>`);
  const proof=await recycle.prepareClRecycleConfirmation(page,cfg,{read:async()=>({entries:[{product:{code:cfg.sku},quantity:1}]})});
  assert.equal(valued,true);
  assert.equal(proof.serialRequired,true);assert.equal(proof.serviceApplied,false);assert.equal(proof.model,recycle.APPROVED_MODEL);assert.equal(await page.evaluate(()=>window.wrong),undefined);assert.equal('refund' in proof,false);
 }finally{await browser.close();}
});

function recycleCarts(){
 const before={entries:[{entryNumber:0,product:{code:cfg.sku},quantity:1,totalPrice:{currencyIso:'CLP',value:14990},selectedAddedServices:[]}],totalPrice:{currencyIso:'CLP',value:14990},hasTradeIn:false,externalServiceEntries:[]};
 const after=structuredClone(before);after.hasTradeIn=true;after.entries[0].selectedAddedServices=[{serviceType:'TRADE_IN',serviceProduct:{code:'T-DEFAULT-TRADEIN'},quantity:1}];after.externalServiceEntries=[{serviceType:'TRADE_IN',provider:'PRODUCT-CL',serviceProduct:{code:'T-DEFAULT-TRADEIN'},quantity:1,orderEntry:{entryNumber:0,product:{code:cfg.sku}},discountAmount:{currencyIso:'CLP',value:0},cashback:[]}];return{before,after};
}
test('Applied Recycle proves exact backend service linkage, quantity and price without inventing a refund',()=>{
 const{before,after}=recycleCarts();const proof=recycle.recycleEvidence(before,after);assert.equal(proof.discount,0);assert.equal(proof.total,14990);assert.equal('refund' in proof,false);
 for(const edit of [a=>a.entries[0].quantity=2,a=>a.hasTradeIn=false,a=>a.externalServiceEntries[0].orderEntry.product.code='OTHER',a=>a.externalServiceEntries[0].quantity=2,a=>a.externalServiceEntries[0].provider='OTHER',a=>a.totalPrice.value=1]){const bad=structuredClone(after);edit(bad);assert.throws(()=>recycle.recycleEvidence(before,bad));}
});
test('Full Recycle applies once, persists exact linked service and removes only its own service',async()=>{
 const browser=await chromium.launch({headless:true});try{let serverApplied=false;const page=await browser.newPage();await page.route('https://s2-smb-api-cdn.ecom-stg.samsung.com/**',async r=>{const method=r.request().method();if(['POST','DELETE'].includes(method)){await new Promise(resolve=>setTimeout(resolve,75));serverApplied=method==='POST';}await r.fulfill({json:{},headers:{'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,DELETE,OPTIONS'}})});const{before,after}=recycleCarts();
 const read=async()=>structuredClone(serverApplied?after:before);
 const prepare=async()=>{
 await page.setContent('<main><button id="unrelated">Remove product</button><div class="service-item__trade-in"><span>Galaxy Book 3 Ultra 16&quot; | Otro GB</span><button id="remove" hidden>Eliminar Recicla y Ahorra</button></div></main><section id="quote" role="dialog"><input placeholder="Número de Serie"><input type="checkbox"><button id="add" disabled>Agregar</button></section><section id="confirmation" role="dialog" hidden><p><span> Estas a punto eliminar </span><span>Recicla y Ahorra</span><span>  el servicio adicional</span></p><button id="yes">Si</button></section>');
 await page.evaluate(()=>{const q=s=>document.querySelector(s);q('#unrelated').onclick=()=>window.wrong=true;q('input[type=checkbox]').onchange=()=>q('#add').disabled=false;q('#add').onclick=async()=>{window.adds=(window.adds||0)+1;q('#quote').hidden=true;q('#remove').hidden=false;await fetch('https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/carts/fixture/entries/0/services',{method:'POST'});window.applied=true;q('#quote').hidden=true;q('#remove').hidden=false};q('#remove').onclick=()=>q('#confirmation').hidden=false;q('#yes').onclick=async()=>{await fetch('https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/current/carts/fixture/entries/0/services',{method:'DELETE'});window.applied=false;window.deletes=(window.deletes||0)+1;q('#remove').hidden=true;q('#confirmation').hidden=true}});return {model:recycle.APPROVED_MODEL};
 };

 const proof=await recycle.runClRecycleJourney(page,cfg,{read,prepare});assert.equal(proof.serviceApplied,true);assert.equal(proof.persisted,true);assert.equal(proof.removed,true);assert.equal(await page.evaluate(()=>window.adds),1);assert.equal(await page.evaluate(()=>window.deletes),1);assert.equal(await page.evaluate(()=>window.wrong),undefined);
 }finally{await browser.close();}
});
