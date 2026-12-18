const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { expect } = require('@playwright/test');
const { plan } = require('../../utils/samRunner.cjs');
const { scope } = require('../../utils/peCardOrderAttempt.cjs');
const { id, assertDirect, isPickupUpdate, matchesCollapsed } = require('../../utils/peGuestPickup.cjs');

const env = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1' };
const args = ['sam', id, '--env=S2', '--headless'];
const baseUrl = new URL('https://stg2.shop.samsung.com/pe/');
const cfg = { environment: 'S2', sku: 'TEST', baseUrl, pdpUrl: new URL('p/TEST', baseUrl), cartUrl: new URL('cart', baseUrl) };
const info = { title: id + ' @dst' };

test('PE pickup requires its own one-shot S2 run, flags and ledger', () => {
  const run = plan(args, env);
  assert.equal(run.env.DST_DIRECT_ORDER_ID, id);
  assert.ok(run.command.includes('--retries=0'));
  assertDirect(cfg, info, run.env);
  for (const invalid of [
    plan(['sam', id], env), plan(['sam', id, '--env=S1'], env), plan([...args, '--list'], env),
    plan(args, { ...env, ALLOW_PAYMENT_SUBMIT: '0' }), plan(args, { ...env, ALLOW_ORDER_SUBMIT: '0' }),
    plan(['dst', '--market=pe', '--env=S2'], { ...env, DST_DIRECT_ORDER_ID: id }),
  ]) {
    assert.equal(invalid.env.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(invalid.env.ALLOW_PAYMENT_SUBMIT, '0');
    assert.throws(() => assertDirect(cfg, info, invalid.env));
  }
  assert.notEqual(scope(cfg, id), scope(cfg, 'SAM-25090'));
  assert.throws(() => scope({ environment:'S1', baseUrl:'https://stg.shop.samsung.com/pe/' }, id));
  for (const wrong of [{ retry:1 }, { repeatEachIndex:1 }, { title:'SAM-25090 @dst' }]) {
    assert.throws(() => assertDirect(cfg, { ...info, ...wrong }, run.env));
  }
  assert.throws(() => assertDirect({ ...cfg, baseUrl:new URL('https://shop.samsung.com/pe/') }, info, run.env));
});

test('PE pickup accepts only native POST to the intended store endpoint', () => {
  const url = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts/current/deliverymodes/updateDeliveryEntriesStorePickup?lang=es_PE';
  const response = (target, method = 'POST') => ({ url: () => target, request: () => ({ method: () => method }) });
  assert.ok(isPickupUpdate(response(url)));
  assert.ok(!isPickupUpdate(response(url, 'GET')));
  for (const wrong of [url.replace('/pe/', '/mx/'), url.replace('s2-', 's1-'), url.replace('updateDeliveryEntriesStorePickup','update')]) {
    assert.ok(!isPickupUpdate(response(wrong)));
  }
});

test('PE collapsed pickup requires actual pickup wording and the selected store', () => {
  const text = 'RECOJO EN TIENDA\nMiraflores Av. Santa Cruz 827';
  assert.ok(matchesCollapsed(text));
  for (const wrong of ['RECOJO EN TIENDA', text.replace('827','8270'), text.replace('Miraflores','Breña'),
    text.replace('RECOJO EN TIENDA','Envío regular')]) assert.ok(!matchesCollapsed(wrong));
});

test('PE pickup reopens a cascading list after a detached option without replaying the selection', async () => {
  const source = fs.readFileSync('flows/pe/dstGuestPickup.js', 'utf8');
  const select = vm.runInNewContext(source.slice(source.indexOf('async function selectLocation'),
    source.indexOf('export async function reachPePickupPayment')) + '\nselectLocation;', { expect });
  const browser = await require('@playwright/test').chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <mat-select name="pickupStoreSelect-department" aria-disabled="false" aria-expanded="false"
        style="display:block;width:100px;height:30px;" onclick="openCombo()"></mat-select>
      <script>
        const combo = document.querySelector('mat-select');
        window.opens = window.actions = 0;
        function openCombo() {
          window.opens++;
          combo.setAttribute('aria-expanded', 'true');
          const option = document.createElement('button');
          option.setAttribute('role', 'option');
          option.textContent = 'LIMA';
          option.onclick = () => { window.actions++; combo.textContent = 'LIMA'; closeCombo(); };
          function closeCombo() { option.remove(); combo.setAttribute('aria-expanded', 'false'); }
          if (window.opens === 1) { option.disabled = true; setTimeout(closeCombo, 120); }
          document.body.appendChild(option);
        }
      </script>
    `);
    await select(page, 'pickupStoreSelect-department', 'LIMA');
    assert.deepEqual(await page.evaluate(() => [window.opens, window.actions]), [2, 1]);
  } finally { await browser.close(); }
});
