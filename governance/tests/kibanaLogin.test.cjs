const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('@playwright/test');
const session=require('../../utils/kibanaSession.cjs');
const config=()=>session.configuration({KIBANA_URL:'https://dashboards-sf-synthetic.cls-10.cloud.logs.services.eu10.hana.ondemand.com/app/discover',KIBANA_ENVIRONMENT:'S2',KIBANA_USER:'qa.user@example.invalid'});
const totp=`<button onclick="window.selected=(window.selected||0)+1;this.hidden=true;document.querySelector('section').hidden=false">Autenticação de dois fatores TOTP</button><section hidden><label for="otp">Código *</label><input id="otp"><button onclick="window.otpSubmitted=true">Continuar</button></section>`;
for(const simultaneous of [false,true])test('Kibana '+(simultaneous?'simultaneous':'two-step')+' email/password reaches TOTP without submitting a code',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();let submitted,loads=0;
  await page.exposeFunction('recordFixture',(user,password)=>{submitted={user,password};});
  await page.route('https://accounts.sap.com/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:`<input name="j_username"><input name="j_password" type="password" ${simultaneous?'':'hidden'}><button onclick="advance()">Continue</button><script>async function advance(){const u=document.querySelector('[name=j_username]'),p=document.querySelector('[name=j_password]');if(p.hidden){p.hidden=false;return}await window.recordFixture(u.value,p.value);location.href='https://ycloud.accounts.ondemand.com/totp'}</script>`}));
  await page.route('https://ycloud.accounts.ondemand.com/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:totp}));
  await page.goto('https://accounts.sap.com/login');
  await session.prepareLoginToTotp(page,config(),{loadPassword:()=>{loads++;return 'synthetic-fixture-password';}});
  assert.deepEqual(submitted,{user:'qa.user@example.invalid',password:'synthetic-fixture-password'});assert.equal(loads,1);assert.equal(await page.evaluate(()=>window.selected),1);assert.equal(await page.evaluate(()=>window.otpSubmitted),undefined);assert.equal(await page.getByLabel('Código *').isVisible(),true);
 }finally{await browser.close();}
});
test('Blank bootstrap navigates to the configured app and healthy sessions never load credentials',async()=>{
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage(),c=config();let loads=0;
  await page.route(c.origin+'/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<main>Discover fixture</main>'}));
  await session.prepareLoginToTotp(page,c,{loadPassword:()=>{loads++;throw Error('must not read credential')}});assert.equal(page.url(),c.url);
  await session.prepareLoginToTotp(page,c,{loadPassword:()=>{loads++;throw Error('must not read credential')}});assert.equal(loads,0);
 }finally{await browser.close();}
});
test('Already selected TOTP stays at the code field and foreign forms receive no credentials',async()=>{
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();let loads=0;
  await page.route('https://ycloud.accounts.ondemand.com/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<label for="otp">Code</label><input id="otp"><button onclick="window.wrong=true">Continue</button>'}));
  await page.goto('https://ycloud.accounts.ondemand.com/totp');await session.prepareLoginToTotp(page,config(),{loadPassword:()=>{loads++;}});assert.equal(await page.evaluate(()=>window.wrong),undefined);
  await page.route('https://foreign.example/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<input name="j_username"><input name="j_password">'}));
  await page.goto('https://foreign.example/login');await assert.rejects(session.prepareLoginToTotp(page,config(),{loadPassword:()=>{loads++;}}),/ORIGIN_UNAPPROVED/);assert.equal(loads,0);
 }finally{await browser.close();}
});

test('English S2 Passcode label reaches the human gate without reading or submitting its value',async()=>{
 const browser=await chromium.launch({headless:true});try{
  const page=await browser.newPage();
  await page.route('https://ycloud.accounts.ondemand.com/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:`<button onclick="this.hidden=true;document.querySelector('section').hidden=false">TOTP Two-Factor Authentication</button><section hidden><label for="j_otpcode">Passcode</label><input id="j_otpcode" name="j_otpcode"><button onclick="window.submitted=true">Continue</button></section>`}));
  await page.goto('https://ycloud.accounts.ondemand.com/totp');
  await session.prepareLoginToTotp(page,config(),{loadPassword:()=>{throw Error('healthy SSO must not load credentials')}});
  assert.equal(await page.getByLabel('Passcode',{exact:true}).isVisible(),true);
  assert.equal(await page.evaluate(()=>window.submitted),undefined);
 }finally{await browser.close();}
});

