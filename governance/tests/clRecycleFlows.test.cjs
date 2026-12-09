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
  await page.route('https://s2-smb-api-cdn.ecom-stg.samsung.com/**',r=>r.fulfill({json:[]}));
  await page.setContent(`<main><button data-an-la="add service:trade-in" onclick="show(0)">Agregar Recicla y Ahorra</button></main><section role="dialog" hidden></section><script>
   const d=document.querySelector('section'),api='https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/tradeIn/services/filterDevices?mainProductCode=SM-S918BZKILTL&provider=PRODUCT-CL&';
   function show(n){d.hidden=false;d.innerHTML=[
    '<h1>¿Cómo funciona Recicla y Ahorra?</h1><button onclick="show(1)">Continuar</button>',
    '<h1>Evalúa tu dispositivo</h1><button onclick="this.nextElementSibling.disabled=false">SI</button><button disabled onclick="show(2)">Continuar</button>',
    '<mat-radio-button data-an-la="trade-in:select device:NOTEBOOK"><input type="radio" checked></mat-radio-button><span onclick="load(&#39;brand&#39;,3)">Samsung</span>',
    '<span onclick="load(&#39;model&#39;,4)">Galaxy Book 3 Ultra 16&quot;</span>',
    '<span onclick="this.nextElementSibling.disabled=false">Otro GB</span><button disabled onclick="show(5)">Continuar</button>',
    '<h1>¡Casi listo! Confirma Recicla y Ahorra</h1><p>Samsung | Galaxy Book 3 Ultra 16&quot; | Otro GB</p><input placeholder="Número de Serie" minlength="8" maxlength="15" required><input type="checkbox"><p>pagarás el precio total de tu nuevo producto</p><button disabled onclick="window.wrong=true">Agregar</button>'
   ][n]}
   async function load(step,n){await fetch(api+step);show(n)}
  </script>`);
  const proof=await recycle.prepareClRecycleConfirmation(page,cfg,{read:async()=>({entries:[{product:{code:cfg.sku},quantity:1}]})});
  assert.equal(proof.serialRequired,true);assert.equal(proof.serviceApplied,false);assert.equal(proof.model,recycle.APPROVED_MODEL);assert.equal(await page.evaluate(()=>window.wrong),undefined);assert.equal('refund' in proof,false);
 }finally{await browser.close();}
});
