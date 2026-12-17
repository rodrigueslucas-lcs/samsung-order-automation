const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium, expect } = require('@playwright/test');
const { plan } = require('../../utils/samRunner.cjs');

test('CL opinion allows a direct explicit S2 order only', () => {
  const id = 'SAM-24828';
  const env = { ALLOW_PAYMENT_SUBMIT:'1', ALLOW_ORDER_SUBMIT:'1' };
  const direct = ['sam', id, '--env=S2', '--headless'];
  const active = plan(direct, env);
  assert.equal(active.env.DST_DIRECT_ORDER_ID, id);
  assert.equal(active.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(active.env.ALLOW_ORDER_SUBMIT, '1');
  assert.ok(active.command.includes('--retries=0'));
  for (const blocked of [
    plan([...direct, '--list'], env), plan(['sam', id], env), plan(['sam', id, '--env=S1'], env),
    plan(direct, { ...env, ALLOW_PAYMENT_SUBMIT:'0' }), plan(direct, { ...env, ALLOW_ORDER_SUBMIT:'0' }),
    plan(['dst', '--market=CL', '--env=S2'], env),
  ]) {
    assert.equal(blocked.env.DST_DIRECT_ORDER_ID, '');
    assert.equal(blocked.env.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(blocked.env.ALLOW_PAYMENT_SUBMIT, '0');
  }
});

const source = fs.readFileSync('flows/cl/dstGuestOpinion.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace('export function', 'function')
  // The isolated static fixture never hydrates an additional control.
  .replace('timeout:30000', 'timeout:500');
const check = vm.runInNewContext(source + '\nverifyClGuestOpinion;', {
  test:{ step:(_, operation) => operation() }, URL,
  expect:(value, message) => expect.configure({ timeout:350 })(value, message),
  evidence:{ recordBusinessEvidence:(info, result) => { info.result = result; } },
});
let browser;
before(async () => { browser = await chromium.launch({ headless:true }); });
after(async () => browser?.close());

test('CL opinion requires the same receipt and a visible opinion control, without feedback submission', async () => {
  const page = await browser.newPage();
  try {
    const order = 'CL260101-88888888';
    await page.route('**/*', route => route.fulfill({
      body:'<main><p>' + order + '</p><button onclick="this.remove()">Danos tu opini&#243;n</button></main>',
      contentType:'text/html',
    }));
    const info = { attach:async (_, image) => assert.ok(image.body.length > 100) };
    const receipt = 'https://stg2.shop.samsung.com/cl/orderConfirmation';
    await page.goto(receipt);
    await check(page, info, order);
    assert.equal(info.result.orderCode, order);
    assert.equal(info.result.opinionActionVisible, true);
    await expect(page.getByRole('button')).toBeVisible();
    await page.evaluate(() => {
      const button = document.querySelector('button');
      button.textContent = 'Ver mi pedido';
      button.insertAdjacentHTML('afterend', '<a href="/">untrusted text</a>');
    });
    let controls;
    await assert.rejects(check(page, {
      attach:async (_, file) => { controls = JSON.parse(file.body); },
    }, order), /opinion/);
    assert.deepEqual(controls, [{ tag:'BUTTON', action:'Ver mi pedido' }, { tag:'A', action:'[redacted]' }]);
    await assert.rejects(check(page, info, 'CL260101-77777777'));
    await page.goto(receipt.replace('/cl/', '/pe/'));
    await assert.rejects(check(page, info, order));
    await page.goto(receipt.replace('orderConfirmation', 'cart'));
    await assert.rejects(check(page, info, order));
  } finally { await page.close(); }
});
