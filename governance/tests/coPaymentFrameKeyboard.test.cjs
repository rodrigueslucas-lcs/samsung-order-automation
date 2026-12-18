const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');const {chromium,expect}=require('@playwright/test');
const source=fs.readFileSync('pages/PaymentPage.js','utf8'),start=source.indexOf('  async typeInMercadoPagoFrame('),end=source.indexOf('  async selectInstallments()',start);assert.ok(start>0&&end>start);const Entry=new Function('expect','return class {'+source.slice(start,end)+'}')(expect.configure({timeout:150}));
async function fixture({covered=false,readonly=false}={},run){const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();await page.setContent(`<style>iframe{position:absolute;top:20px;left:20px;width:300px;height:70px}#cover{position:absolute;z-index:2;top:20px;left:20px;width:310px;height:80px}</style><iframe name="cardNumber" srcdoc='<input id="cardNumber" ${readonly?'readonly':''} value="">'></iframe>${covered?'<div id="cover">checkout column</div>':''}`);const entry=new Entry();entry.page=page;await run(entry,page);}finally{await browser.close();}}
test('CO enters its visible editable iframe field by native keyboard despite parent pointer interception',async()=>fixture({covered:true},async(entry,page)=>{entry.marketProfile={code:'CO'};assert.equal(await page.evaluate(()=>document.elementFromPoint(150,45).id),'cover');await entry.typeInMercadoPagoFrame('iframe[name="cardNumber"]','#cardNumber','00001234');assert.equal(await page.frameLocator('iframe[name="cardNumber"]').locator('#cardNumber').inputValue(),'00001234');assert.equal(await page.locator('#cover').count(),1);}));
test('CO refuses a read-only iframe field before changing its value',async()=>fixture({readonly:true},async(entry,page)=>{entry.marketProfile={code:'CO'};await assert.rejects(entry.typeInMercadoPagoFrame('iframe[name="cardNumber"]','#cardNumber','00001234'));assert.equal(await page.frameLocator('iframe[name="cardNumber"]').locator('#cardNumber').inputValue(),'');}));
test('PE enters an intercepted iframe through validated native keyboard focus',async()=>fixture({covered:true},async(entry,page)=>{entry.marketProfile={code:'PE'};assert.equal(await page.evaluate(()=>document.elementFromPoint(150,45).id),'cover');await entry.typeInMercadoPagoFrame('iframe[name="cardNumber"]','#cardNumber','00001234');assert.equal(await page.frameLocator('iframe[name="cardNumber"]').locator('#cardNumber').inputValue(),'00001234');}));
test('PE refuses a read-only secure field',async()=>fixture({readonly:true},async(entry,page)=>{entry.marketProfile={code:'PE'};await assert.rejects(entry.typeInMercadoPagoFrame('iframe[name="cardNumber"]','#cardNumber','00001234'));assert.equal(await page.frameLocator('iframe[name="cardNumber"]').locator('#cardNumber').inputValue(),'');}));
test('CL enters an intercepted iframe through validated native keyboard focus',async()=>fixture({covered:true},async(entry,page)=>{entry.marketProfile={code:'CL'};assert.equal(await page.evaluate(()=>document.elementFromPoint(150,45).id),'cover');await entry.typeInMercadoPagoFrame('iframe[name="cardNumber"]','#cardNumber','00001234');assert.equal(await page.frameLocator('iframe[name="cardNumber"]').locator('#cardNumber').inputValue(),'00001234');}));
test('CL refuses a read-only secure field',async()=>fixture({readonly:true},async(entry,page)=>{entry.marketProfile={code:'CL'};await assert.rejects(entry.typeInMercadoPagoFrame('iframe[name="cardNumber"]','#cardNumber','00001234'));assert.equal(await page.frameLocator('iframe[name="cardNumber"]').locator('#cardNumber').inputValue(),'');}));
test('MX retains the established pointer-based iframe path',async()=>fixture({},async(entry,page)=>{entry.marketProfile={code:'MX'};await entry.typeInMercadoPagoFrame('iframe[name="cardNumber"]','#cardNumber','00001234');assert.equal(await page.frameLocator('iframe[name="cardNumber"]').locator('#cardNumber').inputValue(),'00001234');}));

test('CL centers an offscreen card host and recovers focus before a single entry', async () => {
  await fixture({}, async (entry, page) => {
    entry.marketProfile = { code: 'CL' };
    const host = page.locator('iframe');
    const input = page.frameLocator('iframe').locator('#cardNumber');
    await host.evaluate(el => { el.style.top = '1800px'; });
    await input.evaluate(el => {
      el.addEventListener('focus', () => el.blur(), { once: true });
      el.addEventListener('input', () => { el.dataset.changes = String(Number(el.dataset.changes || 0) + 1); });
    });
    await entry.typeInMercadoPagoFrame('iframe', '#cardNumber', '1234');
    assert.equal(await input.inputValue(), '1234');
    assert.equal(await input.getAttribute('data-changes'), '4');
    assert.ok(await host.evaluate(el => el.getBoundingClientRect().bottom <= window.innerHeight));
  });
});
