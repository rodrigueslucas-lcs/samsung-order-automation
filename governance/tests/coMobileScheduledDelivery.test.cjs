const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const { hasOnlyScheduledDefault, verifyScheduledTransition } = require('../../flows/co/mobileScheduledDelivery.cjs');

test('CO mobile requires one native scheduled default and an actual visible payment method', async () => {
  const browser = await chromium.launch({ headless:true });
  try {
    const page = await browser.newPage({ viewport:{ width:390, height:844 }, hasTouch:true });
    await page.route('**/*', route => route.fulfill({ contentType:'text/html', body:'<html></html>' }));
    await page.goto('https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_DELIVERY');
    const tab = '<li><div class="delivery-mode-tab selected-mode"><input type="radio" name="group0delivery_mode_option" checked>Agenda tu envío (Gratis)<br>Gratis</div></li>';
    const group = '<ul class="delivery_list">' + tab + '</ul>';
    const attachments = [];
    const info = { title:'SAM-24924 @dst @co @mobile', attach:(...items) => attachments.push(items) };
    const delivery = page.locator('section');
    const check = context => hasOnlyScheduledDefault(page, delivery, context);
    const render = html => page.setContent('<section>' + html + '</section>');
    await render(group);
    assert.equal(await check(info), true);
    assert.equal(await check({ title:'SAM-24908 @co' }), false);
    assert.equal(await check(undefined), false);
    for (const html of [group + group, group.replace(tab,tab + tab), group.replace('Agenda','Recoge'),
      group.replace('Agenda','Otro Agenda'), group.replace('Gratis','Pago'), group.replace('delivery-mode-tab','other')]) {
      await render(html);
      assert.equal(await check(info), false);
    }
    for (const html of [group.replace('checked',''), group.replace('checked','disabled checked'),
      group.replace('group0','group1'), group.replace('selected-mode','')]) {
      await render(html);
      await assert.rejects(check(info));
    }
    await page.goto('https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_PAYMENT');
    await render(group);
    assert.equal(await check(info), false);
    await page.setContent('<section role="region" aria-label="3. Pago"><button hidden>Pagar con PSE</button></section>');
    const transition = verifyScheduledTransition(page, info);
    await page.waitForTimeout(160);
    assert.equal(attachments.length, 0);
    await page.locator('button').evaluate(button => { button.hidden = false; });
    await transition;
    assert.equal(attachments.length, 1);
  } finally {
    await browser.close();
  }
});
