const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const { completeAccountLogin } = require('../../utils/authAccountLogin.cjs');
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function fixturePage(t, html) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: new URL(route.request().url()).hostname === 'account.samsung.com' ? html : '<main>Store</main>',
  }));
  const page = await context.newPage();
  await page.goto('https://account.samsung.com/iam/sign-in/fixture');
  return page;
}

const form = {
  market:'co', hostname:'stg2.shop.samsung.com', timeout:10000, log(){},
  credentials:{email:'fixture@example.test', password:'fixture-only'},
};

for (const step of ['email','password']) test(step + ' empty after rerender is restored before one submit', async t => {
  const page = await fixturePage(t, `
    <input type="${step}" oninput="if(!window.hydrated){window.hydrated=true; this.replaceWith(this.cloneNode(false));document.querySelector('input').value=''}">
    <button onclick="window.attempts=(window.attempts||0)+1;location.href='https://stg2.shop.samsung.com/co/'+(document.querySelector('input').value?'ready':'empty')">${step==='email'?'Next':'Sign in'}</button>`);
  await completeAccountLogin(page, form);
  assert.equal(page.url(), 'https://stg2.shop.samsung.com/co/ready');
});

test('a changed email between fill and submit stops without entering a password', async t => {
  const page = await fixturePage(t, `
    <input type="email" oninput="this.value='other@example.test'">
    <input type="password"><button onclick="window.attempted=true">Sign in</button>`);
  await assert.rejects(completeAccountLogin(page, {...form, timeout:3000}), e=>e.exitCode===79);
  assert.equal(await page.locator('[type=password]').inputValue(), '');
  assert.equal(await page.evaluate(()=>window.attempted), undefined);
});

test('a different prefilled account requires manual review and is not overwritten', async t => {
  const page = await fixturePage(t, '<input type="email" value="other@example.test"><input type="password"><button>Sign in</button>');
  await assert.rejects(completeAccountLogin(page, form), error=>error.exitCode===79);
  assert.equal(await page.locator('[type=email]').inputValue(), 'other@example.test');
  assert.equal(await page.locator('[type=password]').inputValue(), '');
});

test('an MFA prompt mounted by email input blocks the password before submission', async t => {
  const page = await fixturePage(t, `<input type="email" oninput="document.querySelector('label').hidden=false">
    <label hidden>Verification code</label><input type="password"><button onclick="window.attempted=true">Sign in</button>`);
  let clock=0;
  await assert.rejects(completeAccountLogin(page, {...form,timeout:1500,now:()=>clock,pause:async ms=>{clock+=ms;}}),error=>error.exitCode===79);
  assert.equal(await page.locator('[type=password]').inputValue(), '');
  assert.equal(await page.evaluate(()=>window.attempted), undefined);
});


for (const label of ['Iniciar sesión', 'Continuar']) test('CL retained email transition to password with ' + label, async t => {
  const page = await fixturePage(t, `
    <section id="email"><input type="email" value="fixture@example.test"><button disabled>Siguiente</button></section>
    <section id="password" hidden>
      <input type="password">
      <button onclick="window.clicks++; location.href='https://stg2.shop.samsung.com/cl/'+
        (window.clicks===1&&document.querySelector('[type=password]').value==='fixture-only'?'ready':'invalid')">${label}</button>
    </section>
    <script>window.clicks=0</script>`);
  // The provider finishes the previous step while Next is disabled.
  const login = completeAccountLogin(page, {...form, market:'cl', resumeOnly:true,
    resumeEmailPhase:'CHALLENGE', timeout:20000, log(line) {
      if (line.includes('continuing the email step')) {
        void page.evaluate(() => {
          document.querySelector('#email').remove();
          document.querySelector('#password').hidden=false;
        });
      }
    }
  });
  await login;
  assert.equal(page.url(),'https://stg2.shop.samsung.com/cl/ready');
});

test('CL read-only password while loading becomes editable before one submit', async t => {
  const page = await fixturePage(t, `
    <input type="password" readonly>
    <button onclick="location.href='https://stg2.shop.samsung.com/cl/'+
      (document.querySelector('input').value==='fixture-only'?'ready':'invalid')">Iniciar sesión</button>
    <script>setTimeout(()=>document.querySelector('input').readOnly=false,3500)</script>`);
  await completeAccountLogin(page, {...form, market:'cl'});
  assert.equal(page.url(),'https://stg2.shop.samsung.com/cl/ready');
});

test('retained FIRST waits through the empty email-to-password transition without resubmitting',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const html=`<input id="account" value="fixture@example.test"><button onclick="window.submits=(window.submits||0)+1;document.querySelector('#account').hidden=true;this.hidden=true;setTimeout(()=>document.querySelector('#password-step').hidden=false,700)">Siguiente</button><div id="password-step" hidden><input type="password"><button onclick="if(window.submits===1&&document.querySelector('[type=password]').value==='fixture-only')location.href='https://stg2.shop.samsung.com/pe/'">Iniciar sesión</button></div>`;
 await page.route('**/*',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:r.request().url().includes('account.samsung.com')?html:'<main>Fixture</main>'}));
 try{
  await page.goto('https://account.samsung.com/accounts/fixture');
  await completeAccountLogin(page,{market:'pe',hostname:'stg2.shop.samsung.com',credentials:{email:'fixture@example.test',password:'fixture-only'},resumeOnly:true,resumeEmailPhase:'READY',timeout:10000,log(){}});
  await page.waitForURL('https://stg2.shop.samsung.com/pe/');
 }finally{await context.close();}
});
for(const badge of ['class','declared-invisible'])test(`invisible provider badge (${badge}) never blocks automatic email/password submission`,async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const iframe=badge==='class'?'<div class="grecaptcha-badge"><iframe title="reCAPTCHA" srcdoc="Provider badge"></iframe></div>':'<iframe title="reCAPTCHA" src="https://fixture.invalid/anchor?size=invisible"></iframe>';
 const html=`<meta charset="utf-8">${iframe}<input id="account"><button onclick="document.querySelector('#account').hidden=true;this.hidden=true;document.querySelector('#password-step').hidden=false;">Siguiente</button><div id="password-step" hidden><input type="password"><button onclick="if(document.querySelector('[type=password]').value==='fixture-only')location.href='https://stg2.shop.samsung.com/pe/'">Iniciar sesión</button></div>`;
 await page.route('**/*',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:r.request().url().includes('account.samsung.com')?html:'<main>Fixture</main>'}));
 try{await page.goto('https://account.samsung.com/accounts/fixture');await completeAccountLogin(page,{market:'pe',hostname:'stg2.shop.samsung.com',credentials:{email:'fixture@example.test',password:'fixture-only'},timeout:10000,log(){}});await page.waitForURL('https://stg2.shop.samsung.com/pe/');}finally{await context.close();}
});
test('provider resets email when its initial CAPTCHA opens; FIRST restores it and submits both steps',async()=>{
 const context=await browser.newContext(),page=await context.newPage();
 const html=`<input id="account"><button onclick="if(window.solved){document.querySelector('#account').hidden=true;this.hidden=true;document.querySelector('#password-step').hidden=false;}">Siguiente</button><iframe id="widget" title="reCAPTCHA" srcdoc="<div role=checkbox aria-checked=false onclick='parent.postMessage(1,&quot;*&quot;)'>Checkbox</div>"></iframe><iframe id="challenge" title="visual challenge fixture" hidden srcdoc="Human fixture gate"></iframe><div id="password-step" hidden><input type="password"><button onclick="if(document.querySelector('[type=password]').value==='fixture-only')location.href='https://stg2.shop.samsung.com/pe/'">Iniciar sesión</button></div><script>window.addEventListener('message',()=>{document.querySelector('#account').value='';document.querySelector('#challenge').hidden=false;})</script>`;
 await page.route('**/*',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:r.request().url().includes('account.samsung.com')?html:'<main>Fixture storefront</main>'}));
 try{
  await page.goto('https://account.samsung.com/accounts/fixture');
  const outcome=completeAccountLogin(page,{market:'pe',hostname:'stg2.shop.samsung.com',credentials:{email:'fixture@example.test',password:'fixture-only'},timeout:10000,log(){}}).then(()=>null,error=>error);
  await page.waitForFunction(()=>document.querySelector('#account').value==='fixture@example.test');
  await page.evaluate(()=>window.postMessage(1,'*'));
  await page.locator('#challenge').waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('#account').value==='fixture@example.test',{},{timeout:3000});
  assert.equal(await page.locator('[type=password]').inputValue(),'');
  await page.frameLocator('#widget').getByRole('checkbox').evaluate(e=>e.setAttribute('aria-checked','true'));
  await page.evaluate(()=>{window.solved=true;document.querySelector('#challenge').hidden=true;});
  assert.equal(await outcome,null);await page.waitForURL('https://stg2.shop.samsung.com/pe/');
 }finally{await context.close();}
});
for(const interrupted of [false,true])test(`retained email step continues after fixture CAPTCHA (interrupted=${interrupted})`,async()=>{
  const context=await browser.newContext();const page=await context.newPage();
  const html=`<input id="account"><button id="next" onclick="window.clicks=(window.clicks||0)+1;if(!window.started){window.started=true;document.querySelector('#widget').hidden=false;}else if(window.solved){document.querySelector('#account').hidden=true;this.hidden=true;document.querySelector('#password-step').hidden=false;}">Siguiente</button><iframe id="widget" title="reCAPTCHA" hidden srcdoc="<div role=checkbox aria-checked=false onclick='parent.postMessage(1,&quot;*&quot;)'>Checkbox</div>"></iframe><iframe id="challenge" title="visual challenge fixture" hidden srcdoc="Human fixture gate"></iframe><div id="password-step" hidden><input type="password"><button onclick="if(document.querySelector('[type=password]').value==='fixture-only')location.href='https://stg2.shop.samsung.com/mx/'">Iniciar sesión</button></div><script>window.addEventListener('message',()=>document.querySelector('#challenge').hidden=false)</script>`;
  await page.route('**/*',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:r.request().url().includes('account.samsung.com')?html:'<main>Fixture authenticated return</main>'}));
  try {
    await page.goto('https://account.samsung.com/accounts/fixture');
    let audit, signalHandoff;
    const requested = new Promise(resolve => { signalHandoff=resolve; });
    const credentials={email:'fixture@example.test',password:'fixture-only'};
    const login=completeAccountLogin(page,{market:'mx',hostname:'stg2.shop.samsung.com',credentials,timeout:interrupted?5000:15000,log(line){if(line.includes('requires human completion'))signalHandoff(); if(line.startsWith('AUTH_HANDOFF_AUDIT '))audit=JSON.parse(line.slice(19));}});
    const outcome=login.then(()=>null,error=>error);
    await page.locator('#widget').waitFor({state:'visible'});
    await page.evaluate(()=>window.postMessage(1,'*'));
    await Promise.race([Promise.all([requested,page.locator('#challenge').waitFor({state:'visible'})]),outcome.then(error=>{throw error||new Error('Unexpected login without human handoff');})]);
    assert.equal(await page.locator('#account').inputValue(),'fixture@example.test');
    assert.equal(await page.locator('[type=password]').inputValue(),'');
    if(interrupted){assert.equal((await outcome).exitCode,79);assert.equal(audit.emailPhase,'CHALLENGE');assert.equal(audit.passwordAttempted,false);}
    await page.frameLocator('#widget').getByRole('checkbox').evaluate(e=>e.setAttribute('aria-checked','true'));
    await page.evaluate(()=>{window.solved=true;document.querySelector('#challenge').hidden=true;});
    if(interrupted)await completeAccountLogin(page,{market:'mx',hostname:'stg2.shop.samsung.com',credentials,resumeOnly:true,resumeEmailPhase:audit.emailPhase,timeout:7000,log(){}});
    else assert.equal(await outcome,null);
    await page.waitForURL('https://stg2.shop.samsung.com/mx/');
  }finally{await context.close();}
});
for (const market of ['mx','pe','co','cl']) for (const host of ['stg.shop.samsung.com','stg2.shop.samsung.com']) {
  test(market + ' ' + host + ': human resolves fixture challenge, password and Continue are automatic', async () => {
    const context = await browser.newContext(); const page = await context.newPage();
    const widget = '<div role="checkbox" aria-checked="false" onclick="parent.postMessage(\'fixture-challenge\',\'*\')">Checkbox</div>';
    const html = '<meta charset="utf-8"><input type="email"><button id="next" onclick="document.querySelector(\'#widget\').hidden=false;this.hidden=true">Siguiente</button>' +
      '<iframe title="reCAPTCHA" style="visibility:hidden" srcdoc="<div role=checkbox aria-checked=false>Old widget</div>"></iframe>' +
      '<iframe id="widget" title="reCAPTCHA" hidden srcdoc="' + widget.replaceAll('&','&amp;').replaceAll('"','&quot;') + '"></iframe>' +
      '<iframe id="challenge" title="visual challenge fixture" hidden srcdoc="Manual fixture gate"></iframe>' +
      '<div id="password-step" hidden><input type="password"><button onclick="if(document.querySelector(\'[type=password]\').value!==\'fixture-only\')throw Error(\'Fixture password missing\');location.href=\'https://' + host + '/' + market + '/\'">Continuar</button></div>' +
      '<script>window.addEventListener("message",e=>{if(e.data==="fixture-challenge")document.querySelector("#challenge").hidden=false;});</script>';
    await page.route('**/*', route => route.fulfill({ status:200, contentType:'text/html; charset=utf-8', body:route.request().url().includes('account.samsung.com') ? html : '<main>Fixture storefront</main>' }));
    try {
      await page.goto('https://account.samsung.com/accounts/fixture');
      const login = completeAccountLogin(page,{market,hostname:host,credentials:{email:'fixture@example.test',password:'fixture-only'},timeout:15000,log(){}});
      // This is a local fixture simulating the human, never a provider CAPTCHA.
      await page.locator('#widget').waitFor({state:'visible'});
      await page.evaluate(()=>window.postMessage('fixture-challenge','*'));
      await page.locator('#challenge').waitFor({state:'visible'});
      assert.equal(await page.locator('input[type=password]').inputValue(),'');
      await page.frameLocator('#widget').getByRole('checkbox').evaluate(n=>n.setAttribute('aria-checked','true'));
      await page.evaluate(()=>{document.querySelector('#challenge').hidden=true;document.querySelector('#password-step').hidden=false;});
      await login;
      await page.waitForURL('https://' + host + '/' + market + '/');
      assert.equal(new URL(page.url()).hostname,host);
    } finally { await context.close(); }
  });
}

for (const market of ['mx','pe','co','cl']) for (const host of ['stg.shop.samsung.com','stg2.shop.samsung.com']) {
 test(market+' '+host+': password submission continues through mandatory policy gate without optional consent', async()=>{
  const context=await browser.newContext(),page=await context.newPage();
  const terms=`<label><input id="TC" type="checkbox">Términos y condiciones</label><label><input id="PN" type="checkbox">Aviso de privacidad</label><label><input id="all" type="checkbox">All</label><input id="marketing" type="checkbox"><button onclick="if(!document.querySelector('#TC').checked||!document.querySelector('#PN').checked||document.querySelector('#all').checked||document.querySelector('#marketing').checked)throw Error('Policy scope mismatch');location.href='https://${host}/${market}/'">Acepto</button>`;
  const password=`<input type="password"><button onclick="if(document.querySelector('[type=password]').value!=='fixture-only')throw Error('Missing password');location.href='https://account.samsung.com/iam/sign-in/status/terms'">Iniciar sesión</button>`;
  let passwordSubmits=0;
  await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.pathname.endsWith('/terms'))passwordSubmits++;return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:u.hostname===host?'<main>Storefront</main>':u.pathname.endsWith('/terms')?'<div id=policy></div><script>setTimeout(()=>document.querySelector("#policy").innerHTML='+JSON.stringify(terms)+',300)</script>':password});});
  try {await page.goto('https://account.samsung.com/iam/sign-in/password');await completeAccountLogin(page,{market,hostname:host,credentials:{email:'fixture@example.test',password:'fixture-only'},timeout:10000,log(){}});assert.equal(passwordSubmits,1);assert.equal(new URL(page.url()).hostname,host);}finally{await context.close();}
 });
}

test('private EPP form populates the configured account and password once without fill steps', async t => {
  const page = await fixturePage(t, `
    <section><input type="email"><button onclick="if(document.querySelector('input').value==='fixture@example.test'){this.parentElement.hidden=true;document.querySelector('aside').hidden=false}">Next</button></section>
    <aside hidden><input type="password"><button onclick="if(document.querySelector('[type=password]').value==='fixture-only')location.href='https://stg2.shop.samsung.com/co/ready'">Sign in</button></aside>`);
  const log = [];
  const proto = Object.getPrototypeOf(page.locator('input'));
  t.mock.method(proto, 'fill', () => { throw Error('No credential in Playwright fill'); });
  await completeAccountLogin(page, { ...form, privateTestInput: true, timeout: 30000, log: line => log.push(line) });
  assert.equal(new URL(page.url()).pathname, '/co/ready');
  assert.equal(log.filter(line => line.endsWith('configured email populated')).length, 1);
  assert.equal(log.filter(line => line.endsWith('configured password populated')).length, 1);
  for (const value of Object.values(form.credentials)) assert.ok(!log.join('').includes(value));
});
