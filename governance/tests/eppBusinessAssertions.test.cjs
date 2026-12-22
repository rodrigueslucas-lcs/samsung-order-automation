const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const { assertStoreRoute, proveCheckout, proveFilterEffect, provePdpVariantSelection, chooseConfiguredPdpFromPlp, proveTooltipAboveBackToTop, completeContact } = require('../../utils/eppBusinessAssertions.cjs');
const { getEppContact } = require('../../utils/eppRuntimeData.cjs');
const { getEppCartTextPatterns } = require('../../utils/eppBusinessAssertions.cjs');
const config = { market: 'MX', environment: 'S2', rootUrl: new URL('https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/') };
let browser;
test.before(async () => { browser = await chromium.launch({ headless: true }); });
test.after(async () => { await browser?.close(); });

test('CL Base native summary trigger still requires a visible tooltip above Back to Top',async()=>{
 const html=z=>`<style>body{height:1800px}button{position:fixed;bottom:10px;right:10px;z-index:10}[role=tooltip]{display:none;position:fixed;bottom:15px;right:15px;z-index:${z};width:160px;height:60px;background:white}</style><main><div class="summary-rewards-benefit"><app-tooltip><span class="delivery-info-tooltip" tabindex="0" onmouseover="document.querySelector('[role=tooltip]').style.display='block'"><mat-icon role="img" aria-hidden="true" data-mat-icon-name="icon-info"><svg width="16" height="16"><path d="M1 1H15V15Z"/></svg></mat-icon></span></app-tooltip></div></main><button>Volver al inicio</button><div role="tooltip">Información de Rewards</div>`;
 await fixture(html(30),page=>proveTooltipAboveBackToTop(page),'cart',new URL('https://stg2.shop.samsung.com/cl/'));
 await fixture(html(0),page=>assert.rejects(proveTooltipAboveBackToTop(page)),'cart',new URL('https://stg2.shop.samsung.com/cl/'));
 await fixture(html(30),page=>assert.rejects(proveTooltipAboveBackToTop(page),/no tooltip trigger/),'cart',new URL('https://stg2.shop.samsung.com/co/'));
});
test('CL Alianzas S2 requires the native rewards tooltip above the footer control and a working return to top', async () => {
  const root = new URL('https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/');
  const html = (z, click) => `
    <style>
      body { height: 1800px }
      main { position: absolute; bottom: -900px }
      button, [role=tooltip] { position: fixed; bottom: 10px; right: 10px; z-index: 10 }
      [role=tooltip] { width: 200px; height: 60px; background: white; z-index: ${z} }
    </style>
    <main><div class="summary-rewards-benefit"><app-tooltip>
      <span class="delivery-info-tooltip" tabindex="0" onmouseenter="tip.hidden=false" onmouseleave="tip.hidden=true">Info</span>
    </app-tooltip></div></main>
    <footer><button class="btn-back-to-top" onclick="${click}">Volver al inicio</button></footer>
    <div id="tip" role="tooltip" hidden>Información de Rewards</div>`;
  const working = html(30, 'window.scrollTo(0,0)');
  await fixture(working, proveTooltipAboveBackToTop, 'cart', root);
  await fixture(html(0, 'window.scrollTo(0,0)'), page =>
    assert.rejects(proveTooltipAboveBackToTop(page), /behind the visible tooltip/), 'cart', root);
  await fixture(html(30, ''), page =>
    assert.rejects(proveTooltipAboveBackToTop(page), /must scroll the cart to the top/), 'cart', root);
  await fixture(working, page => assert.rejects(proveTooltipAboveBackToTop(page), /no tooltip trigger/),
    'cart', new URL('https://stg.shop.samsung.com/cl/multistore/alianzas/alianzas/'));
});

async function fixture(html, action, suffix = 'cart', root = config.rootUrl) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await page.goto(new URL(suffix, root).href);
    return await action(page);
  } finally { await context.close(); }
}
test('CL EPP cart text accepts actual template padding and nonbreaking spaces',async()=>{
  await fixture('<p> Tienes&nbsp;4 productos en tu carro </p><h2>Resumen</h2>',async page=>{
    const patterns=getEppCartTextPatterns('CL');
    assert.equal(await page.getByText(patterns.cartPageTitlePattern).isVisible(),true);
    assert.equal(await page.getByRole('heading',{name:patterns.orderSummaryPattern}).isVisible(),true);
  });
});
test('CL and CO cart labels do not change MX/PE contracts',()=>{
  for(const market of ['MX','PE']){
    const patterns=getEppCartTextPatterns(market);
    assert.equal(patterns.cartPageTitlePattern.test('Tienes 1 producto en tu carrito'),true);
    assert.equal(patterns.orderSummaryPattern.test('Resumen de la orden'),true);
    assert.equal(patterns.orderSummaryPattern.test('Resumen'),false);
  }
});

test('CO EPP uses its observed cart count and summary without changing CL labels',async()=>{
  await fixture('<p>Tienes 1 Producto(s) en tu carrito</p><h2>Resumen</h2>',async page=>{
    const patterns=getEppCartTextPatterns('CO');
    assert.equal(await page.getByText(patterns.cartPageTitlePattern).isVisible(),true);
    assert.equal(await page.getByRole('heading',{name:patterns.orderSummaryPattern}).isVisible(),true);
    assert.equal(patterns.cartPageTitlePattern.test('Tienes 1 producto en tu carrito'),true);
    assert.equal(patterns.cartPageTitlePattern.test('Tienes 1 producto en tu carro'),false);
  });
});

test('CO contact accepts the rendered shipping CTA and natural person without company opt-in',async()=>{
  const co={market:'CO',rootUrl:new URL('https://stg2.shop.samsung.com/co/multistore/co_epp_agre/co_epp_agre/')};
  const context=await browser.newContext();
  try{
    const page=await context.newPage();
    const html='<input name="email"><input name="firstName"><input name="lastName"><input name="phone"><button role="combobox" aria-label="Tipo de documento" onclick="document.querySelector(\'#passport\').hidden=false">Documento</button><button id="passport" role="option" hidden>Número de pasaporte</button><input name="vatNumber"><label><input type="checkbox">Persona Natural</label><label><input type="checkbox">Compra (Empresa)</label><button onclick="if(document.querySelector(\'input[type=checkbox]\').checked&&!document.querySelectorAll(\'input[type=checkbox]\')[1].checked)location.search=\'?step=CHECKOUT_STEP_DELIVERY\'">Continuar con el método de envío</button>';
    await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:html}));
    await page.goto(new URL('checkout/one?step=CHECKOUT_STEP_CONTACT_INFO',co.rootUrl).href);
    await completeContact(page,co,{email:'fixture@example.test',firstName:'Cliente',lastName:'Prueba',phone:'3001234567',documentType:'Número de pasaporte',documentNumber:'AB1234567'});
    assert.equal(new URL(page.url()).searchParams.get('step'),'CHECKOUT_STEP_DELIVERY');
  }finally{await context.close();}
});
test('EPP rejects Production, Base Store, other programme and account as checkout proof', () => {
  for (const url of ['https://www.samsung.com/shop/', 'https://stg2.shop.samsung.com/mx/checkout/one', 'https://stg2.shop.samsung.com/mx/multistore/other/other/checkout/one', 'https://account.samsung.com/']) assert.throws(() => assertStoreRoute(url, config, /^checkout\//));
  assert.doesNotThrow(() => assertStoreRoute(new URL('checkout/one', config.rootUrl), config, /^checkout\//));
});
test('PLP filter proves selection AND changed product results', async () => {
  await fixture(`<cx-facet><label><input type="checkbox" onchange="document.querySelectorAll('.product-card')[1].remove()">Phone</label></cx-facet><div class="product-card"><a href="p/A">A</a></div><div class="product-card"><a href="p/B">B</a></div>`, page => proveFilterEffect(page, config), 'c/phones');
});

test('PDP variant proves a changed SKU and selected control together',async()=>{
 await fixture(`<main><p id="sku">QA-A</p><button class="bttn selected">Blue</button><button class="bttn" onclick="history.pushState({},'', 'QA-B');document.querySelector('#sku').textContent='QA-B';document.querySelector('.selected').classList.remove('selected');this.classList.add('selected')">Black</button></main>`,async page=>{
  const result=await provePdpVariantSelection(page,config);assert.equal(result.beforeSku,'QA-A');assert.equal(result.sku,'QA-B');assert.equal(result.label,'Black');
 },'p/QA-A');
});
test('cosmetic-only variant selection is not a PDP PASS',async()=>{
 await fixture(`<main><p>QA-A</p><button class="bttn selected">Blue</button><button class="bttn" onclick="this.classList.add('selected')">Black</button></main>`,page=>assert.rejects(provePdpVariantSelection(page,config,{timeout:100})),'p/QA-A');
});

test('MX PDP closes a lingering header hover dim and centers variants below sticky navigation',async()=>{
 await fixture(`<style>header{position:fixed;top:0;left:0;right:0;height:100px;z-index:20}.global-header-dim.active{position:fixed;inset:100px 0 0;background:#0005}.anchor{position:fixed;top:100px;left:0;right:0;height:100px;background:white;z-index:10}main{padding-top:220px;min-height:2000px}</style><header><div class="global-header-dim active" onclick="this.classList.remove('active');this.hidden=true;window.dismissed=true"></div></header><div class="anchor">Sticky PDP navigation</div><main><p id="sku">QA-A</p><button class="bttn selected">Blue</button><button class="bttn" onclick="history.pushState({},'', 'QA-B');document.querySelector('#sku').textContent='QA-B';document.querySelector('.selected').classList.remove('selected');this.classList.add('selected')">Black</button></main>`,async page=>{
  page.setDefaultTimeout(1200);
  const result=await provePdpVariantSelection(page,config,{timeout:1500});
  assert.equal(result.sku,'QA-B');assert.equal(await page.evaluate(()=>window.dismissed),true);
 },'p/QA-A');
});
test('variant navigation cannot substitute a Base Store product for EPP proof',async()=>{
 await fixture(`<main><p id="sku">QA-A</p><button class="bttn selected">Blue</button><button class="bttn" onclick="history.pushState({},'', '/mx/p/QA-B');document.querySelector('#sku').textContent='QA-B';this.classList.add('selected')">Black</button></main>`,page=>assert.rejects(provePdpVariantSelection(page,config,{timeout:100}),/staging multistore/),'p/QA-A');
});
test('checkout proof requires actual multistore checkout content', async () => {
  await fixture('<input name="firstName" aria-label="firstName">', page => proveCheckout(page, config), 'checkout/one?step=CHECKOUT_STEP_CONTACT_INFO');
});

test('CL registered checkout accepts its rendered Delivery heading without blank Contact inputs',async()=>{
 const cl={market:'CL',environment:'S2',rootUrl:new URL('https://stg2.shop.samsung.com/cl/multistore/alianzas/alianzas/')};
 await fixture('<h2>2. Información de despacho</h2>',async page=>{
  await page.goto(new URL('checkout/one?step=CHECKOUT_STEP_DELIVERY',cl.rootUrl).href);
  await proveCheckout(page,cl);
 });
});
test('PLP-to-PDP selects the exact configured product variant before Add', async () => {
  const current = { ...config, sku: 'QA-SKU', pdpUrl: new URL('p/QA-SKU',config.rootUrl) };
  await fixture(`<a href="${current.pdpUrl.href}">Configured variant</a>`, async page => {
    await page.route('**/p/QA-SKU', route => route.fulfill({ contentType:'text/html', body:'<p>QA-SKU</p>' }));
    await chooseConfiguredPdpFromPlp(page,current);
  }, 'c/phones');
});
test('official Back to Top assertion proves tooltip visually covers control', async () => {
  await fixture('<button style="position:fixed;bottom:10px;right:10px;width:120px;height:50px;z-index:1">Back to top</button><div role="tooltip" style="position:fixed;bottom:10px;right:10px;width:120px;height:50px;z-index:2;background:white">Help</div>', proveTooltipAboveBackToTop);
});
test('official tooltip assertion rejects control above popup', async () => {
  await fixture('<button style="position:fixed;bottom:10px;right:10px;width:120px;height:50px;z-index:3">Back to top</button><div role="tooltip" style="position:fixed;bottom:10px;right:10px;width:120px;height:50px;z-index:2;background:white">Help</div>', page => assert.rejects(() => proveTooltipAboveBackToTop(page)));
});
test('tooltip stacking is proven without requiring rectangle overlap', async () => {
  await fixture('<button style="position:fixed;bottom:10px;right:10px;z-index:1">Back to top</button><div role="tooltip" style="position:fixed;top:10px;left:10px;z-index:2">Help</div>', proveTooltipAboveBackToTop);
});
test('tooltip above normal-flow control does not require an explicit control stacking context', async () => {
  await fixture('<button>Back to top</button><div role="tooltip" style="position:fixed;bottom:10px;right:10px;z-index:1060">Help</div>', proveTooltipAboveBackToTop);
});
test('negative tooltip stacking does not pass against a normal-flow control', async () => {
  await fixture('<button>Back to top</button><div role="tooltip" style="position:fixed;bottom:10px;right:10px;z-index:-1">Help</div>', page => assert.rejects(() => proveTooltipAboveBackToTop(page)));
});
test('registered contact proves prefilled email, filled fields and delivery transition', async () => {
  await fixture(`<input name="email" value="synthetic@example.invalid"><input name="firstName"><input name="lastName"><input name="phone"><button onclick="history.pushState({},'', '?step=CHECKOUT_STEP_DELIVERY')">Continuar</button>`, page => completeContact(page, config, { firstName:'QA',lastName:'Fixture',phone:'5555555555' }), 'checkout/one?step=CHECKOUT_STEP_CONTACT_INFO');
});
test('missing contact data is scoped to exact environment and market', () => {
  const io = { existsSync: () => true, readFileSync: () => JSON.stringify({ S1:{ MX:{ contact:{ firstName:'QA',lastName:'Fixture',phone:'5555555555' } } } }) };
  assert.equal(getEppContact(config, io), null);
  assert.ok(getEppContact({ ...config, environment:'S1' }, io));
});

test('CO cart summary uses rendered product-count subtotal while other markets retain Subtotal',()=>{
 const co=getEppCartTextPatterns('CO');assert.equal(co.summaryProductPattern.test('Resumen 2 Productos $25.999.800'),true);assert.equal(co.summaryProductPattern.test('Resumen Total $25.999.800'),false);
 for(const market of ['MX','PE','CL'])assert.equal(getEppCartTextPatterns(market).summaryProductPattern,undefined);
});

test('missing tooltip mass is distinct from a missing or incorrectly stacked Back to Top',async()=>{
 await fixture('<button style="position:fixed;bottom:10px">Back to top</button>',page=>assert.rejects(proveTooltipAboveBackToTop(page),e=>e.code==='EPP_TOOLTIP_TRIGGER_NOT_AVAILABLE'));
});

test('variant selection never clicks a purchase action sharing the variant CSS class',async()=>{await fixture(`<main><p id="sku">QA-A</p><button class="bttn" onclick="window.cartTouched=true">Agregar al carrito</button><button class="bttn selected">Blue</button><button class="bttn" onclick="history.pushState({},'', 'QA-B');document.querySelector('#sku').textContent='QA-B';document.querySelector('.selected').classList.remove('selected');this.classList.add('selected')">Black</button></main>`,async page=>{const result=await provePdpVariantSelection(page,config);assert.equal(result.sku,'QA-B');assert.equal(await page.evaluate(()=>Boolean(window.cartTouched)),false);},'p/QA-A');});

test('CO empty contact skeleton gets one GET recovery before any field submission',async()=>{const cfg={market:'CO',environment:'S2',program:'co_epp_agre',rootUrl:new URL('https://stg2.shop.samsung.com/co/multistore/co_epp_agre/co_epp_agre/')};await fixture(`<main><section role="region" aria-label="1. Detalles del cliente"><input name="email"></section></main><script>const n=Number(sessionStorage.count||0)+1;sessionStorage.count=n;if(n===1)document.querySelector('section').replaceChildren();</script>`,async page=>{const email=await require('../../utils/eppBusinessAssertions.cjs').waitForEppContactEmail(page,cfg,{timeout:100});assert.equal(await email.count(),1);assert.equal(await page.evaluate(()=>sessionStorage.count),'2');},'checkout/one?step=CHECKOUT_STEP_CONTACT_INFO',cfg.rootUrl);});

test('PE waits for delayed login choices and never clicks guest checkout as a registered substitute',async()=>{await fixture('<div id="choices"></div><script>setTimeout(()=>{document.querySelector("#choices").innerHTML="<button>Samsung Checkout Express</button><button>Checkout como invitado</button>"},300)</script>',async page=>{assert.equal(await require('../../utils/eppBusinessAssertions.cjs').waitForPeRegisteredCheckout(page,page.getByRole('button',{name:'Continuar',exact:true})),false);});});
test('PE registered Continue is available without requiring guest choices',async()=>{await fixture('<button>Continuar</button>',async page=>{assert.equal(await require('../../utils/eppBusinessAssertions.cjs').waitForPeRegisteredCheckout(page,page.getByRole('button',{name:'Continuar',exact:true})),true);});});

test('MX exact empty contact skeleton recovers its GET once without bypassing Contact',async()=>{
 const cfg={market:'MX',environment:'S2',program:'pymesmx',rootUrl:new URL('https://stg2.shop.samsung.com/mx/multistore/pymesmx/pymesmx/')};
 await fixture('<section role="region" aria-label="1. Información de contacto"><input name="email"></section><script>sessionStorage.n=Number(sessionStorage.n||0)+1;if(sessionStorage.n==="1")document.querySelector("section").replaceChildren();</script>',async page=>{
  const email=await require('../../utils/eppBusinessAssertions.cjs').waitForEppContactEmail(page,cfg,{timeout:100});assert.equal(await email.count(),1);assert.equal(await page.evaluate(()=>sessionStorage.n),'2');
 },'checkout/one?step=CHECKOUT_STEP_CONTACT_INFO',cfg.rootUrl);
});
test('PE incomplete or hidden login choices do not invent an authentication block',async()=>{await fixture('<button>Samsung Checkout Express</button><button hidden>Checkout como invitado</button>',async page=>{await assert.rejects(require('../../utils/eppBusinessAssertions.cjs').waitForPeRegisteredCheckout(page,page.getByRole('button',{name:'Continuar',exact:true}),{timeout:300}));});});

test('MX resumed Delivery uses its own Edit control when a Contact GET would resume Delivery',async()=>{
 const cfg={...config,program:'pymesmx'};
 const html=`<div role="tab" aria-disabled="true">1. Información de contacto QA Fixture <a class="actions__edit" onclick="editContact()"><svg role="img"><title>edit</title></svg>Editar</a></div><div><button onclick="sessionStorage.wrongEdit='1'">Editar</button></div><section id="form" hidden><input name="email" value="synthetic@example.invalid"><input name="firstName"><input name="lastName"><input name="phone"><button onclick="submitContact()">Continuar</button></section><section role="region" aria-label="2. Método de Entrega" id="delivery">Delivery</section><script>history.replaceState({},'', '?step=CHECKOUT_STEP_DELIVERY');function editContact(){sessionStorage.edits=Number(sessionStorage.edits||0)+1;setTimeout(()=>{history.pushState({},'', '?step=CHECKOUT_STEP_CONTACT_INFO');document.querySelector('#form').hidden=false;document.querySelector('#delivery').hidden=true;},50);}async function submitContact(){sessionStorage.submits=Number(sessionStorage.submits||0)+1;await fetch('https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pymesmx/users/current/carts/current/checkout/update',{method:'POST'});history.pushState({},'', '?step=CHECKOUT_STEP_DELIVERY');document.querySelector('#form').hidden=true;document.querySelector('#delivery').hidden=false;}</script>`;
 await fixture(html,async page=>{
  let contactGets=0;page.on('request',r=>{if(r.isNavigationRequest()&&new URL(r.url()).searchParams.get('step')==='CHECKOUT_STEP_CONTACT_INFO')contactGets++;});
  await require('../../utils/eppBusinessAssertions.cjs').waitForEppContactEmail(page,cfg,{timeout:2000});
  let updates=0;await page.route('**/checkout/update',async route=>{updates++;await new Promise(resolve=>setTimeout(resolve,100));await route.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:'{}'});});
  await completeContact(page,cfg,{firstName:'QA',lastName:'Fixture',phone:'5555555555'});
  assert.equal(updates,1);
  assert.equal(contactGets,0);assert.equal(await page.evaluate(()=>sessionStorage.submits),'1');
  assert.equal(await page.evaluate(()=>sessionStorage.edits),'1');
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('wrongEdit')),null);
  assert.equal(new URL(page.url()).searchParams.get('step'),'CHECKOUT_STEP_DELIVERY');
 },'checkout/one?step=CHECKOUT_STEP_DELIVERY');
});

for(const variant of ['other-programme','missing-summary','missing-form','missing-edit'])test(`MX Contact recovery rejects ${variant}`,async()=>{
 const cfg={...config,program:variant==='other-programme'?'other':'pymesmx'};
 const summary=variant==='missing-summary'?'':`<div role="tab">1. Información de contacto QA Fixture ${variant==='missing-edit'?'':'<button>Editar</button>'}</div>`;
 await fixture(summary,async page=>{
  let contactGets=0;page.on('request',r=>{if(r.isNavigationRequest())contactGets++;});
  await assert.rejects(require('../../utils/eppBusinessAssertions.cjs').waitForEppContactEmail(page,cfg,{timeout:100}));
  assert.equal(contactGets,0);
 },'checkout/one?step=CHECKOUT_STEP_DELIVERY');
});
