const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const { observeAnonymousCart, recoverAnonymousCart } = require('../../utils/authAnonymousCartRecovery.cjs');
const { prepareAuthStorefront } = require('../../utils/authStorefrontReady.cjs');
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function fixture(market, environment, { anonymous = true, cartStatus = 400, accessStatus = 400, errorType = 'ServletError', blank = true } = {}) {
  const host = environment === 'S2' ? 'stg2.shop.samsung.com' : 'stg.shop.samsung.com';
  const home = `https://${host}/${market}/`;
  const api = `https://${environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`;
  const prefix = `/tokocommercewebservices/v2/${market}/users/current`;
  const context = await browser.newContext();
  const cookies = [`${market}-cart`, 'preserved-fixture-identity', 'another-market-cart'].map(name => ({name,value:'synthetic-fixture',domain:'.samsung.com',path:'/',secure:true}));
  await context.addCookies(cookies);
  const page = await context.newPage();
  const methods = [];
  await context.route('**/*', async route => {
    const request = route.request(); methods.push(request.method());
    const url = new URL(request.url());
    if (url.hostname === host) {
      if (url.pathname === '/getcookie.html') return route.fulfill({contentType:'text/html',body:'<html><body>You can access pages now</body></html>'});
      const stale = (await context.cookies()).some(cookie => cookie.name === market + '-cart');
      const text = !blank || !stale ? '<button aria-label="My Profile">Profile fixture</button>' : 'Skip to Header Skip to Main Content Skip to Footer';
      return route.fulfill({contentType:'text/html',body:`<html><body>${text}<script>Promise.all(['','/carts/current','/checkAccess'].map(p=>fetch('${api}${prefix}'+p).then(r=>r.text()))).then(()=>window.probesDone=true)</script></body></html>`});
    }
    const status = url.pathname.endsWith('/carts/current') ? cartStatus : url.pathname.endsWith('/checkAccess') ? accessStatus : 200;
    return route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(status===200 ? {uid:anonymous?'anonymous':'synthetic-registered-user'} : {errors:[{type:errorType,message:'The application has encountered an error'}]})});
  });
  observeAnonymousCart(page, home);
  const load = async () => { await page.goto(home); await page.waitForFunction(() => window.probesDone); };
  return { context, page, home, cookies, methods, load, close:()=>context.close() };
}

for (const market of ['mx','pe','co','cl']) for (const environment of ['S1','S2']) test(`${market} ${environment}: native auth readiness repairs only the proven stale anonymous cart binding`, async () => {
  const s = await fixture(market, environment);
  try {
    const before = await s.context.cookies();
    await prepareAuthStorefront(s.page,{market,homeUrl:s.home,setupUrl:new URL('/getcookie.html',s.home).href,
      navigate:(page,url,options)=>page.goto(url,options),prepareWindow:async()=>{},log(){},healthCheck:async()=>{},controlTimeoutMs:500});
    assert.equal(await s.page.getByRole('button',{name:'My Profile',exact:true}).isVisible(),true);
    assert.deepEqual(await s.context.cookies(),before.filter(cookie=>cookie.name!==market+'-cart'));
    assert.equal(await recoverAnonymousCart(s.page),false);
    assert.ok(s.methods.every(method=>method==='GET'));
  } finally { await s.close(); }
});

for (const [label, options] of [['registered identity',{anonymous:false}],['only cart error',{accessStatus:200}],['only access error',{cartStatus:200}],['different error',{errorType:'ValidationError'}],['server outage',{cartStatus:503,accessStatus:503}],['nonblank storefront',{blank:false}]]) test(`${label}: never clear cookies`, async () => {
  const s=await fixture('cl','S2',options);
  try { const before=await s.context.cookies(); await s.load(); assert.equal(await recoverAnonymousCart(s.page),false); assert.deepEqual(await s.context.cookies(),before); }
  finally { await s.close(); }
});

test('live Samsung Account challenge prevents cart recovery',async()=>{
  const s=await fixture('cl','S2');
  try {
    const before=await s.context.cookies();await s.load();
    await s.context.route('https://account.samsung.com/**',route=>route.fulfill({contentType:'text/html',body:'Human challenge fixture'}));
    const account=await s.context.newPage();await account.goto('https://account.samsung.com/accounts/fixture');
    assert.equal(await recoverAnonymousCart(s.page),false);assert.deepEqual(await s.context.cookies(),before);assert.equal(account.isClosed(),false);
  } finally {await s.close();}
});

test('production and another market are outside the recovery scope',async()=>{
  assert.throws(()=>observeAnonymousCart({},'https://www.samsung.com/cl/'),/Invalid/);
  const s=await fixture('cl','S2');
  try {const before=await s.context.cookies();await s.load();await s.page.goto('https://stg2.shop.samsung.com/co/');assert.equal(await recoverAnonymousCart(s.page),false);assert.deepEqual(await s.context.cookies(),before);}
  finally{await s.close();}
});
