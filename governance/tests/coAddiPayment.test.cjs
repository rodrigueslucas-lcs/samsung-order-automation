const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const { plan } = require('../../utils/samRunner.cjs');
const { addiButton, manualAddi, keepResultOpen } = require('../../utils/coAddiPayment.cjs');

test('manual payment is explicit, local, headed and limited to one new CO Addi S2 order', () => {
  const args = ['sam','SAM-24914','--env=S2','--new-order','--manual-payment'];
  const run = plan(args, {});
  assert.equal(run.env.SAM_MANUAL_PAYMENT, 'SAM-24914');
  assert.equal(run.env.BROWSER_MODE, 'headed');
  assert.ok(run.command.includes('--retries=0'));
  assert.equal(plan([...args,'--list'], {}).env.SAM_MANUAL_PAYMENT, undefined);
  assert.equal(plan(args.slice(0,-1), run.env).env.SAM_MANUAL_PAYMENT, undefined);
  assert.throws(() => plan(args,{CI:'1'}));
  for (const invalid of ['--headless','--debug','--pause-before-payment']) {
    assert.throws(() => plan([...args,invalid],{}));
  }
  for (const arg of ['--env=S2','--new-order']) assert.throws(() => plan(args.filter(a=>a!==arg),{}));
  assert.throws(() => plan(args.map(a=>a==='SAM-24914'?'SAM-24915':a),{}));
});

test('two Addi components, one operator click and no automatic repeat or close', async t => {
  const browser = await chromium.launch({headless:true});
  t.after(() => browser.close());
  const context = await browser.newContext({serviceWorkers:'block'});
  const page = await context.newPage();
  const origin = 'https://s2-smb-api-cdn.ecom-stg.samsung.com';
  const post = '/tokocommercewebservices/v2/co/users/current/carts/current/paymentmodes/co-addipay/submitOrder';
  const button = '<button data-an-la="payment:pay now:addipay">PAGAR AHORA</button>';
  let posts = 0, holds = 0;
  await context.route('**/*', route => {
    if (route.request().method() === 'POST') posts++;
    return route.fulfill({ status:200, contentType:'text/html', body:'<main>' +
      '<app-payment-mode-addi-pay>Para evitar rechazos de tu tarjeta:' + button + '</app-payment-mode-addi-pay>' +
      '<app-payment-mode-addi-pay>Compra hoy en cuotas' + button + '</app-payment-mode-addi-pay></main>' });
  });
  await page.goto(origin + '/fixture');
  await page.evaluate(path => document.querySelector('main').onclick = () =>
    fetch(path, {method:'POST'}).catch(()=>{}), post);
  const pay = addiButton(page.locator('main'));
  assert.equal(await pay.count(), 1);
  const result = manualAddi(page, pay, { setTimeout:n => assert.equal(n,0) }, { begin:()=>holds++ });
  await page.locator('button[style*="outline"]').waitFor({timeout:10000});
  assert.match(await pay.locator('..').innerText(), /Compra hoy en cuotas/);
  assert.equal(posts,0);
  await pay.click();
  assert.equal((await result).status(),200);
  const close = keepResultOpen(page);
  await Promise.all([page.waitForEvent('requestfailed',{timeout:8000}),pay.click()]);
  assert.equal(posts,1);
  assert.equal(holds,1);
  assert.equal(page.isClosed(),false);
  await page.close();
  await close;
});
