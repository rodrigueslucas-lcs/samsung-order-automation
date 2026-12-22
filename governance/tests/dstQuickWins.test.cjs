const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium, expect: baseExpect } = require('@playwright/test');
const presentation = require('../../flows/smb/cartPresentation');
const expect = baseExpect.configure({ timeout: 300 });
const source = fs.readFileSync('flows/smb/dstQuickWinAssertions.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/export (?=(?:async )?function)/g, '');
const api = vm.runInNewContext(source + '\n({observeCart,summary,invalidPeAddress,stickyAtScrollPositions});', { expect, presentation, URL });
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function fixture(market, html, action, checkout = false) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await context.route('**/*', route => route.fulfill({ contentType: 'text/html', body: html }));
    const page = await context.newPage();
    await page.goto(`https://stg2.shop.samsung.com/${market}/${checkout ? 'checkout/one?step=CHECKOUT_STEP_DELIVERY' : 'cart'}`);
    return await action(page);
  } finally { await context.close(); }
}

function summaryHtml({ label = 'Subtotal', subtotal, total, discount = '', promotion = '', checkout = false, wrongTotal = false }) {
  return `<style>body{margin:0}.left{position:absolute;left:30px;top:20px;width:650px}cx-cart-totals-v2{display:block;position:absolute;left:850px;width:400px;top:20px}</style>
    ${checkout ? '<mat-accordion class="checkout-steps left">Saved delivery, no textbox or radio</mat-accordion>' : '<div class="left">SKU-FIXTURE</div>'}
    <cx-cart-totals-v2><cx-order-summary-v2><h2>Resumen</h2>
    <div class="cx-summary-row"><div class="cx-summary-label">${label}</div><div class="cx-summary-amount">${subtotal}</div></div>
    ${discount ? `<div class="cx-summary-row"><div class="cx-summary-label">Descuento Total</div><div class="cx-summary-amount">${discount}</div></div>` : ''}
    <div class="cx-summary-row cart-summary-wrapper"><h3>Total</h3><div class="cx-summary-amount summary-total__amount">${wrongTotal ? '$1' : total}</div></div>
    ${promotion}</cx-order-summary-v2></cx-cart-totals-v2>`;
}

test('CL gross subtotal and separate discount match captured DTO semantics; bad total still fails', async () => {
  const model = { subTotal: { value: 1414980 }, totalDiscounts: { value: 1924999 }, totalPrice: { value: 1414980 }, vouchers: [], promotions: [] };
  const data = { subtotal: '$3.339.979', discount: '$1.924.999', total: '$1.414.980' };
  await fixture('cl', summaryHtml(data), page => api.summary(page, { sku: 'SKU-FIXTURE' }, { read: async () => model }, { rightSide: true }));
  await fixture('cl', summaryHtml({ ...data, wrongTotal: true }), page => assert.rejects(api.summary(page, { sku: 'SKU-FIXTURE' }, { read: async () => model })));
});

test('CO numeric-products row replaces Subtotal label without dropping price proof', async () => {
  const model = { subTotal: { value: 349597700 }, totalDiscounts: { value: 0 }, totalPrice: { value: 349597700 }, vouchers: [], promotions: [] };
  await fixture('co', summaryHtml({ label: ' 23 productos ', subtotal: '$ 349.597.700', total: '$ 349.597.700' }), page => api.summary(page, { sku: 'SKU-FIXTURE' }, { read: async () => model }));
  await fixture('co', summaryHtml({ label: '23 productos', subtotal: '$1', total: '$ 349.597.700' }), page => assert.rejects(api.summary(page, { sku: 'SKU-FIXTURE' }, { read: async () => model })));
});

test('checkout right-side assertion works for saved delivery without any visible field', async () => {
  const model = { subTotal: { value: 24999 }, totalDiscounts: { value: 0 }, totalPrice: { value: 24999 }, vouchers: [], promotions: [] };
  await fixture('mx', summaryHtml({ subtotal: '$24,999.00', total: '$24,999.00', checkout: true }), page => api.summary(page, {}, { read: async () => model }, { rightSide: true }), true);
});

test('PE applied rules with empty firedMessages are valid; unsupported message contracts fail', async () => {
  let listener;
  const page = { on: (_event, fn) => { listener = fn; }, off() {} };
  const observer = api.observeCart(page, 'PE', 'S2');
  const cart = { entries: [], appliedProductPromotions: [{ promotion: { firedMessages: [] } }] };
  const emit = body => listener({ url: () => 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts/current', request: () => ({ method: () => 'GET' }), ok: () => true, json: async () => body });
  emit(cart); assert.equal((await observer.read()).promotions.length, 0);
  emit({ ...cart, appliedProductPromotions: [{ promotion: { firedMessages: ['Public fixture promotion'] } }] });
  assert.equal((await observer.read()).promotions[0], 'Public fixture promotion');
  emit({ ...cart, appliedProductPromotions: [{ promotion: {} }] });
  await assert.rejects(observer.read(), /DST_PROMOTION_MESSAGES_CONTRACT_UNPROVEN/);
});

test('applied promotion and voucher must actually be visible; no silent conditional pass', async () => {
  const model = { subTotal: { value: 9889.2 }, totalDiscounts: { value: 1108.8 }, totalPrice: { value: 9889.2 }, vouchers: ['QA-VOUCHER'], promotions: ['<b>Public fixture promotion</b>'] };
  const base = { subtotal: 'S/ 10,998.00', discount: 'S/ 1,108.80', total: 'S/ 9,889.20' };
  await fixture('pe', summaryHtml({ ...base, promotion: '<span>QA-VOUCHER</span><span>Public fixture promotion</span>' }), page => api.summary(page, {}, { read: async () => model }));
  await fixture('pe', summaryHtml(base), page => assert.rejects(api.summary(page, {}, { read: async () => model })));
});

test('MX zero-discount fixture cannot silently pass the mandatory Savings requirement', async () => {
  const model = { subTotal: { value: 24999 }, totalDiscounts: { value: 0 }, totalPrice: { value: 24999 }, vouchers: [], promotions: [] };
  const html = summaryHtml({ subtotal: '$24,999.00', total: '$24,999.00', promotion: '<a>Ver cupones disponibles</a>' });
  await fixture('mx', html, page => assert.rejects(api.summary(page, { sku: 'SKU-FIXTURE' }, { read: async () => model }, { mxCart: true }), /DST_DATA_REQUIRED/));
});

test('PE invalid address proves native invalidity and associated mat-error without aria-invalid', async () => {
  const html = `<input aria-label="line1" required aria-describedby="address-error" value="Valid fixture street" onblur="document.querySelector('mat-error').hidden=this.validity.valid"><mat-error id="address-error" hidden>Por favor, ingrese dirección.</mat-error>`;
  await fixture('pe', html, page => api.invalidPeAddress(page, { selectNewAuthenticatedAddress: async () => {}, fillAddress: async () => {} }, {}), true);
  await fixture('pe', html.replace('aria-describedby="address-error"', ''), page => assert.rejects(api.invalidPeAddress(page, { selectNewAuthenticatedAddress: async () => {}, fillAddress: async () => {} }, {}), /DST_ADDRESS_ERROR_ASSOCIATION_MISSING/), true);
});

test('mobile sticky still rejects an ordinary delivery CTA and accepts a real fixed CTA', async () => {
  await fixture('pe', '<button>Continue fixture</button>', page => assert.rejects(api.stickyAtScrollPositions(page, page.getByRole('button'), 'Checkout fixture'), /not inside a sticky/));
  await fixture('pe', '<div style="position:fixed;bottom:0"><button>Continue fixture</button></div>', page => api.stickyAtScrollPositions(page, page.getByRole('button'), 'Checkout fixture'));
});

test('mobile quick win uses mobile UA, touch and mobile context rather than only resizing Desktop Chrome', async () => {
  const flow = fs.readFileSync('flows/smb/dstQuickWins.js', 'utf8');
  const options = vm.runInNewContext(flow.slice(flow.indexOf('export function dstContextOptions'), flow.indexOf('export async function validateDstRegisteredIdentity')).replace('export function', 'function') + '\ndstContextOptions;', {
    devices: require('@playwright/test').devices,
    desktopViewport: require('../../utils/desktopViewport.cjs'),
  });
  const context = await browser.newContext(options({ mobile: true }));
  try {
    const page = await context.newPage();
    assert.match(await page.evaluate(() => navigator.userAgent), /Android.*Mobile/);
    assert.ok(await page.evaluate(() => navigator.maxTouchPoints > 0));
    assert.equal(page.viewportSize().width, 390);
    assert.equal(options().isMobile, undefined);
  } finally { await context.close(); }
});

test('SAP maintenance is an explicit prerequisite blocker for all markets, never session expiry', async () => {
  const flow = fs.readFileSync('flows/smb/dstQuickWins.js', 'utf8');
  const preflight = vm.runInNewContext(flow.slice(flow.indexOf('export async function assertDstCommerceAvailable'), flow.indexOf('export async function withDstRegistered')).replace('export async function', 'async function') + '\nassertDstCommerceAvailable;', { URL, AbortSignal });
  for (const market of ['mx','pe','co','cl']) {
    const config = { environment: 'S2', baseUrl: `https://stg2.shop.samsung.com/${market}/` };
    await assert.rejects(preflight(config, { request: async (url, options) => {
      assert.equal(new URL(url).pathname, `/tokocommercewebservices/v2/${market}/users/current`);
      assert.equal(options.redirect, 'manual');
      return { status: 503, text: async () => '<html><title>SAP Commerce Cloud - Maintenance</title></html>' };
    } }), error => error.code === 'DST_ENVIRONMENT_BLOCKED' && /identity is unproven, not expired/.test(error.message));
    for (const status of [200,401,403]) await preflight(config, { request: async () => ({ status }) });
  }
  await assert.rejects(preflight({ environment: 'S2', baseUrl: 'https://www.samsung.com/mx/' }, { request: () => assert.fail('Production must never be probed') }), /REQUIRES_STAGING/);
  await assert.rejects(preflight({ environment: 'S2', baseUrl: 'https://stg2.shop.samsung.com/mx/' }, { request: async () => { throw Error('fixture DNS failure'); } }), error => error.code === 'DST_COMMERCE_PREFLIGHT_UNPROVEN');
});

test('DST registered initialization preserves the QST storage and session-recovery contract', () => {
  const flow = fs.readFileSync('flows/smb/dstQuickWins.js', 'utf8');
  const wrapper = flow.slice(flow.indexOf('export async function withDstRegistered'), flow.indexOf('async function fillAndAssert'));
  assert.match(wrapper, /storageState: auth\.requireAuthState\(\)/);
  assert.match(wrapper, /applyAuthSessionStorage\(context, \{ guardFuturePages: false \}\)/);
  assert.match(wrapper, /await validateDstRegisteredIdentity\(page, auth, options\)/);
  const identity = flow.slice(flow.indexOf('export async function validateDstRegisteredIdentity'), flow.indexOf('export async function assertDstCommerceAvailable'));
  assert.match(identity, /await auth\.validateAuthenticatedSession\(page\)/);
  assert.doesNotMatch(wrapper, /installPersistedBrowserState|validateCurrentPageAuthenticated|page\.goto/);
});

test('mobile DST proves the native profile at bootstrap and restores mobile UI, UA and touch before business actions', async () => {
  const flow = fs.readFileSync('flows/smb/dstQuickWins.js', 'utf8');
  const validate = vm.runInNewContext(flow.slice(flow.indexOf('export async function validateDstRegisteredIdentity'), flow.indexOf('export async function assertDstCommerceAvailable')).replace('export async function', 'async function') + '\nvalidateDstRegisteredIdentity;');
  const context = await browser.newContext({ ...require('@playwright/test').devices['Pixel 5'], viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.setContent('<meta name="viewport" content="width=device-width"><style>@media(max-width:700px){button{display:none}}</style><button>My Profile</button><p>Cerrar sesión</p>');
    const profile = page.getByRole('button', { name: 'My Profile', exact: true });
    await expect(profile).toBeHidden();
    let proved = false;
    await validate(page, { validateAuthenticatedSession: async () => {
      await expect(profile).toBeVisible();
      await expect(page.getByText('Cerrar sesión', { exact: true })).toBeVisible();
      proved = true;
    } }, { mobile: true });
    assert.equal(proved, true);
    assert.deepEqual(page.viewportSize(), { width: 390, height: 844 });
    await expect(profile).toBeHidden();
    assert.match(await page.evaluate(() => navigator.userAgent), /Android.*Mobile/);
    assert.ok(await page.evaluate(() => navigator.maxTouchPoints > 0));
    await assert.rejects(validate(page, { validateAuthenticatedSession: async () => { throw Error('identity not proven'); } }, { mobile: true }), /identity not proven/);
    assert.deepEqual(page.viewportSize(), { width: 390, height: 844 });
  } finally { await context.close(); }
});

test('CL saved contact reopens only its native Edit and validates the actual form', async () => {
  const flow = fs.readFileSync('flows/smb/dstQuickWins.js', 'utf8');
  const contact = vm.runInNewContext(flow.slice(flow.indexOf('async function fillAndAssert'), flow.indexOf('export async function reachDelivery')).replace('export async function contact', 'async function contact') + '\ncontact;', { expect });
  const html = `<div data-activestepname="CHECKOUT_STEP_CONTACT_INFO"><div role="tab" aria-disabled="true"><a class="actions__edit" onclick="document.querySelector('form').hidden=false;history.pushState({},'', '?step=CHECKOUT_STEP_CONTACT_INFO')">Editar</a></div></div>
    <a onclick="window.wrongEdit=true">Editar</a><form hidden onsubmit="return false"><input aria-label="email" value="fixture@example.invalid"><input aria-label="firstName"><input aria-label="lastName"><input aria-label="phone"><input aria-label="vatNumber"><button onclick="history.pushState({},'', '?step=CHECKOUT_STEP_DELIVERY')">Continuar a despacho</button></form>`;
  await fixture('cl', html, async page => {
    await contact(page, 'CL'); assert.match(page.url(), /CHECKOUT_STEP_DELIVERY/);
    assert.equal(await page.getByRole('textbox', { name: 'vatNumber', exact: true }).inputValue(), '12357399-4');
    assert.equal(await page.evaluate(() => window.wrongEdit), undefined);
  }, true);
});

test('CO Contact waits for delayed native schema and still proves every field before Delivery', async () => {
  const flow = fs.readFileSync('flows/smb/dstQuickWins.js', 'utf8');
  const contact = vm.runInNewContext(flow.slice(flow.indexOf('async function fillAndAssert'), flow.indexOf('export async function reachDelivery')).replace('export async function contact', 'async function contact') + '\ncontact;', { expect, coReminder: require('../../flows/co/notificationReminder.cjs') });
  const fields = ['firstName', 'lastName', 'phone', 'vatNumber', 'companyEmail', 'companyName', 'companyId', 'companyPhone'];
  const html = `<meta charset="utf-8"><form hidden onsubmit="return false"><input aria-label="email" value="synthetic@example.invalid">${fields.map(name => `<input aria-label="${name}">`).join('')}
    <mat-select name="identificationType" onclick="document.querySelector('[role=option]').hidden=false">Documento</mat-select>
    <span role="option" hidden onclick="document.querySelector('mat-select').textContent='Pasaporte';this.hidden=true">Pasaporte</span>
    <input type="checkbox" aria-label="Persona Natural"><input type="checkbox" name="purchaseCompany">
    <button type="button" onclick="history.pushState({},'', '?step=CHECKOUT_STEP_DELIVERY')">Continuar con el método de envío</button></form><div role="dialog" aria-modal="true" class="ins-preview-wrapper" style="display:none;position:fixed;inset:0;z-index:99999;background:white"><div class="ins-web-opt-in-reminder-body">Synthetic notification reminder</div><button onclick="this.parentElement.style.display='none'">¡Listo!</button></div>`;
  await fixture('co', html, async page => {
    await page.evaluate(() => {
      history.replaceState({}, '', '?step=CHECKOUT_STEP_CONTACT_INFO');
      setTimeout(() => document.querySelector('form').hidden = false, 700);
      setTimeout(() => document.querySelector('[role=dialog]').style.display = 'block', 300);
    });
    await contact(page, 'CO');
    assert.match(page.url(), /CHECKOUT_STEP_DELIVERY/);
    for (const name of fields) await expect(page.getByRole('textbox', { name, exact: true })).not.toHaveValue('');
    await expect(page.locator('input[name="purchaseCompany"]')).toBeChecked();
    await expect(page.getByRole('dialog')).toBeHidden();
  }, true);
});


test('CL mobile cart preparation restores viewport on success/failure and leaves other contexts unchanged',async()=>{
 const flow=fs.readFileSync('flows/smb/dstQuickWins.js','utf8');
 const prepare=vm.runInNewContext(flow.slice(flow.indexOf('export async function prepareDstCart')).replace('export async function','async function')+'\nprepareDstCart;');
 const context=await browser.newContext({...require('@playwright/test').devices['Pixel 5'],viewport:{width:390,height:844}});
 try{
  const page=await context.newPage();await page.setContent('<meta name="viewport" content="width=device-width"><style>@media(max-width:700px){button{display:none}}</style><button>My Profile</button>');
  const profile=page.getByRole('button',{name:'My Profile',exact:true});
  for(const fails of [false,true]){
   const work=()=>prepare(page,async()=>{await expect(profile).toBeVisible();assert.match(await page.evaluate(()=>navigator.userAgent),/Android.*Mobile/);assert.ok(await page.evaluate(()=>navigator.maxTouchPoints>0));if(fails)throw Error('fixture preparation failed');return 'native cart';},{market:'CL',mobile:true});
   if(fails)await assert.rejects(work(),/preparation failed/);else assert.equal(await work(),'native cart');
   assert.deepEqual(page.viewportSize(),{width:390,height:844});await expect(profile).toBeHidden();
  }
  for(const options of [{market:'PE',mobile:true},{market:'CL',mobile:false}])await prepare(page,async()=>{assert.deepEqual(page.viewportSize(),{width:390,height:844});},options);
 }finally{await context.close();}
});
