const test = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('@playwright/test');
const policy = require('../../utils/peDstPdpTradeUp.cjs');
const { api, shop, smbApi, site } = require('../../utils/peDstPdpTrade.cjs');

const info = { title: 'SAM-25073 @dst @pe @base-store' };
const env = { TEST_MARKET: 'PE', TEST_SUITE: 'DST', TEST_STORE: 'BASE_STORE', DST_ENVIRONMENT: 'S2', DST_PRIORITY: 'P2' };
const config = { market: 'PE', environment: 'S2', baseUrl: new URL('/pe/', shop),
  setupUrl: new URL('/getcookie.html', shop), cartUrl: new URL('/pe/cart', shop) };
const line = { product: { code: policy.sku }, entryNumber: 1, quantity: 1 };
const service = { serviceType: 'TRADE_UP', serviceProduct: { code: 'TEST-TV' }, quantity: 1 };
const external = { ...service, orderEntry: line, discountAmount: { currencyIso: 'PEN', value: 50 } };
const cart = { code: 'test', entries: [{ ...line, selectedAddedServices: [service] }],
  externalServiceEntries: [external], totalPrice: { currencyIso: 'PEN', value: 2749 } };

test('SAM-25073 accepts only PE S2 Base Store without other permissions or repeats', () => {
  policy.assertScope(info, config, env);
  for (const change of [{ TEST_STORE: 'EPP' }, { TEST_SUITE: 'QST' }, { DST_ENVIRONMENT: 'S1' },
    { ALLOW_REWARDS_REDEEM: '1' }, { ALLOW_PROFILE_WRITE: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' },
    { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_CRONJOB_RUN: '1' }]) {
    assert.throws(() => policy.assertScope(info, config, { ...env, ...change }));
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-25072 @dst' }]) {
    assert.throws(() => policy.assertScope({ ...info, ...change }, config, env));
  }
  assert.throws(() => policy.assertScope(info, { ...config, cartUrl: new URL('/mx/cart', shop) }, env));
});

test('PE authorizes native Trade-up only, never Trade-in or a cart service mutation', () => {
  const form = api + site + 'pdp/assessment/TRADE_UP';
  const quote = shop + site + 'users/current/carts/current/assessment/TRADE_UP/json';
  const add = smbApi + site + 'addToCart/multi/';
  assert.equal(policy.operation('POST', form), 'questions');
  assert.equal(policy.operation('POST', quote), 'assessment');
  assert.equal(policy.operation('POST', add), 'add');
  for (const url of [quote.replace('TRADE_UP', 'TRADE_IN'), form.replace('/pe/', '/mx/'),
    add.replace('s2-', 's1-'), api + site + 'users/current/carts/current/entries/1/services']) {
    assert.equal(policy.operation('POST', url), null);
  }
  assert.equal(policy.operation('DELETE', add), null);
});

test('PE rejects existing guest lines, unknown carts, unrelated services and ambiguous PEN amounts', () => {
  assert.equal(policy.emptyCart({ entries: [], code: 'test' }), 'test');
  for (const before of [cart, { entries: [] }, { code: 'test', entries: [], externalServiceEntries: [{}] }]) {
    assert.throws(() => policy.emptyCart(before));
  }
  assert.equal(policy.quote('Descuento por Ecocanje s/ 50.00'), 50);
  for (const value of ['S/ 50.00 S/ 60.00', '$50.00', 'S/ 0.00', 'S/ 50.001']) {
    assert.throws(() => policy.quote(value));
  }
});

test('PE requires the quoted Trade-up service on the same TV and entry in the reloaded cart', () => {
  assert.equal(policy.verifyCart(cart, 'test', 50).persisted, true);
  assert.throws(() => policy.verifyCart(cart, 'test', 25));
  for (const change of [{ code: 'changed' }, { entries: [line] }, { externalServiceEntries: [] },
    { entries: [{ ...cart.entries[0], quantity: 2 }] }, { entries: [cart.entries[0], line] },
    { hasTradeIn: true }, { totalPrice: { currencyIso: 'CLP', value: 2749 } }]) {
    assert.throws(() => policy.verifyCart({ ...cart, ...change }, 'test', 50));
  }
  for (const change of [{ serviceType: 'TRADE_IN' }, { serviceProduct: { code: 'OTHER' } },
    { quantity: 2 }, { orderEntry: { ...line, entryNumber: 0 } }, { orderEntry: { ...line, product: { code: 'OTHER' } } },
    { discountAmount: { currencyIso: 'CLP', value: 50 } }]) {
    assert.throws(() => policy.verifyCart({ ...cart, externalServiceEntries: [{ ...external, ...change }] }, 'test', 50));
  }
});

test('PE captures the original failed selection before cleanup without leaking form or request data', async () => {
  const source = require('node:fs').readFileSync('flows/pe/dstPdpTradeUp.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace('export async function', 'async function');
  const loadSelection = new Function('policy', source + '\nreturn selectEcocanjeWithEvidence;');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    await page.setContent('<div class="trade-in"><label>Ecocanje' +
      '<input type="radio" an-la="trade-up:yes" checked value="PRIVATE"></label></div>' +
      '<section class="trade-in-popup" hidden></section><div role="dialog">PRIVATE</div>');
    const before = page.listenerCount('response');
    const original = Error('popup did not open');
    const select = loadSelection({
      ...policy,
      async selectEcocanje() {
        page.emit('response', {
          request: () => ({ method: () => 'POST' }), status: () => 503,
          url: () => api + site + 'pdp/assessment/TRADE_UP?test=PRIVATE',
        });
        throw original;
      },
    });
    let captured;
    const evidence = { async attach(name, data) { captured = JSON.parse(data.body); } };
    const requests = { questions: null, assessment: null, blockedCommerceWrites: 1 };
    await assert.rejects(select(page, page.locator('.trade-in'), evidence, requests), e => e === original);
    assert.deepEqual(captured, {
      onPdp: false, controls: [{ checked: true, disabled: false, focused: false, labels: 1 }],
      requests: { questions: 503, assessment: null, blockedCommerceWrites: 1 },
      popupShells: 1, visiblePopups: 0, visibleDialogs: 1, visibleAlerts: 0,
    });
    assert.equal(page.listenerCount('response'), before);
    const success = loadSelection({ ...policy, selectEcocanje: async () => 50 });
    captured = null;
    assert.equal(await success(page, page.locator('.trade-in'), evidence, requests), 50);
    assert.equal(captured, null);
    assert.equal(page.listenerCount('response'), before);
  } finally { await browser.close(); }
});

test('Synthetic PE PDP requires explicit Ecocanje terms and an unchanged applied discount before Add', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    const panel = page.locator('.pd-select-option.trade-in');
    for (const applied of [50, 40]) {
      await page.setContent('<div class="pd-select-option trade-in">' +
        '<input type="radio" an-la="trade-up:yes" onchange="document.querySelector(\'.trade-in-popup\').hidden=false">' +
        '<div class="result-trade-in" hidden>Samsung OLED TVs S/ ' + applied + '.00 ' +
        '<button class="remove-trade-in-result">Eliminar</button></div></div>' +
        '<div class="trade-in-popup" hidden>' +
        '<div><button onclick="this.disabled=true">OLED TVs</button><button onclick="this.disabled=true">Samsung</button></div>' +
        '<div hidden>Número de serie<input type="text"></div>' +
        '<div hidden>Descuento por Ecocanje S/ 50.00 Samsung OLED TVs' +
        '<label><input type="checkbox">Programa Ecocanje</label></div>' +
        '<button class="trade-in-popup__btn-continue">Continuar</button></div>');
      await page.evaluate(() => {
        const dialog = document.querySelector('.trade-in-popup');
        const sections = dialog.querySelectorAll('div');
        const next = dialog.querySelector('.trade-in-popup__btn-continue');
        let step = 0;
        next.onclick = () => {
          if (step === 0 && sections[0].querySelectorAll('button:disabled').length !== 2) return;
          if (step === 1 && sections[1].querySelector('input').value !== 'QATESTPE0001') return;
          if (step === 2) {
            if (sections[2].querySelector('input').checked) {
              dialog.hidden = true;
              document.querySelector('.result-trade-in').hidden = false;
            }
          } else {
            sections[step].hidden = true;
            sections[++step].hidden = false;
          }
        };
      });
      if (applied === 50) assert.equal(await policy.selectEcocanje(page, panel), 50);
      else await assert.rejects(policy.selectEcocanje(page, panel), /CHANGED_QUOTE/);
    }
  } finally { await browser.close(); }
});
