const {test}=require('node:test'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {buyerDashboardReady}=require('../../scripts/paypal-sandbox-session.cjs');
test('native headingless sandbox dashboard needs accepted protected response and visible sign-out, never URL/HTTP alone',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<a href="/signout">Cerrar sesión</a>'}));
  await page.goto('https://www.sandbox.paypal.com/myaccount/summary');
  assert.equal(await buyerDashboardReady(page,true),true);
  assert.equal(await buyerDashboardReady(page,false),false);
  await page.locator('a').evaluate(a=>a.style.display='none');assert.equal(await buyerDashboardReady(page,true),false);
  await page.goto('https://www.paypal.com/myaccount/summary');assert.equal(await buyerDashboardReady(page,true),false);
  await page.goto('https://www.sandbox.paypal.com/signin');assert.equal(await buyerDashboardReady(page,true),false);
 }finally{await browser.close()}
});
