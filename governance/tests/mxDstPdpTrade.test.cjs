const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium, expect } = require('@playwright/test');
const { getMxConfig } = require('../../utils/mxConfig');
const trade = require('../../utils/mxDstPdpTrade.cjs');

const info = { title: 'SAM-24980 @dst', retry: 0, repeatEachIndex: 0 };
const env = {
  ENVIRONMENT: 'S2', MX_QST_ENVIRONMENT: 'S2', PW_VIDEO: '0', PW_TRACE: '0',
  AUTH_MARKET_LEASE: 'local', AUTH_MARKET_LEASE_MARKET: 'mx', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2',
  ALLOW_ORDER_SUBMIT: '0', ALLOW_PAYMENT_SUBMIT: '0', ALLOW_PROFILE_WRITE: '0', ALLOW_REWARDS_REDEEM: '0', ALLOW_CRONJOB_RUN: '0',
  TEST_MARKET: 'MX', TEST_STORE: 'BASE_STORE', TEST_SUITE: 'DST', DST_PRIORITY: 'P2', DST_ENVIRONMENT: 'S2',
  DST_DIRECT_TRADE_ID: 'SAM-24980', PLAYWRIGHT_NO_COPY_PROMPT: '1', MX_TRADE_IN_IMEI: '0'.repeat(15),
};
const config = getMxConfig({ MX_QST_ENVIRONMENT: 'S2' });
const api = 'https://s2-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/mx/';
const current = api + 'users/current/carts/current';

test('SAM-24980 requires an individual, nonfinancial MX S2 guest run and excludes replay', () => {
  trade.assertScope(info, config, env);
  for (const change of [{ TEST_MARKET: 'CO' }, { TEST_STORE: 'EPP' }, { TEST_SUITE: 'QST' },
    { DST_ENVIRONMENT: 'S1' }, { DST_PRIORITY: 'P1' }, { DST_DIRECT_TRADE_ID: '' }, { PLAYWRIGHT_NO_COPY_PROMPT: '0' },
    { MX_TRADE_IN_IMEI: '' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_PROFILE_WRITE: '1' },
    { ALLOW_REWARDS_REDEEM: '1' }, { ALLOW_CRONJOB_RUN: '1' }, { PW_VIDEO: '1' }, { DEBUG: 'pw:api' },
    { AUTH_MARKET_LEASE: '' }, { AUTH_MARKET_LEASE_MARKET: 'co' }, { PW_TRACE: '1' }, { ENVIRONMENT: 'S1' }]) {
    assert.throws(() => trade.assertScope(info, config, { ...env, ...change }));
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-24983 @dst' }]) {
    assert.throws(() => trade.assertScope({ ...info, ...change }, config, env));
  }
  assert.throws(() => trade.assertScope(info, { ...config, cartUrl: new URL('/pe/cart', config.baseUrl) }, env));
  const spec = fs.readFileSync('tests/markets/mx/dst/base-store/pdp-trade-in.spec.js', 'utf8');
  for (const mode of ['trace', 'video', 'screenshot']) assert.ok(spec.includes(mode + ": 'off'"));
});

test('Only MX S2 Trade-in questions, assessment and a single PDP Add are accepted in sequence', () => {
  const add = api + 'addToCart/multi/';
  const assessment = current.replace('s2-api', 's2-smb-api') + '/assessment/TRADE_IN/json';
  assert.equal(trade.operation('GET', current), 'read');
  assert.equal(trade.operation('POST', api + 'pdp/assessment/TRADE_IN'), 'questions');
  assert.equal(trade.operation('POST', assessment), 'assessment');
  assert.equal(trade.operation('POST', add), 'add');
  for (const url of [add.replace('s2-', 's1-'), add.replace('/mx/', '/pe/'), assessment.replace('TRADE_IN', 'TRADE_UP'),
    current + '/entries/0/services', current + '/payments', api + 'users/current/orders']) {
    assert.equal(trade.operation('POST', url), null);
  }
  assert.equal(trade.operation('DELETE', add), null);
  const gate = trade.createGate();
  assert.equal(gate.consume('add'), false);
  gate.startQuestions();
  assert.equal(gate.consume('questions'), true);
  assert.equal(gate.consume('assessment'), false);
  gate.startAssessment();
  assert.throws(() => gate.startAdd());
  assert.equal(gate.consume('assessment'), true);
  assert.equal(gate.consume('assessment'), false);
  gate.startAdd();
  assert.equal(gate.consume('add'), true);
  assert.equal(gate.consume('add'), false);
  assert.equal(gate.added(), true);
  gate.close();
  assert.throws(() => gate.startAdd());
  assert.throws(() => gate.startQuestions());
});

test('Preserve occupied carts and require a linked service on the original MX cart and exact S25 Ultra line', () => {
  const before = { code: 'test', entries: [] };
  const service = { serviceType: 'TRADE_IN', quantity: 1, serviceProduct: { code: 'fixture' } };
  const line = { product: { code: trade.sku }, quantity: 1, entryNumber: 0, selectedAddedServices: [service] };
  const external = { ...service, orderEntry: line };
  const cart = { code: 'test', entries: [line], externalServiceEntries: [external], hasTradeIn: true,
    totalPrice: { currencyIso: 'MXN', value: 100 } };
  for (const prior of [cart, {}, { ...before, totalUnitCount: 1 }, { ...before, appliedVouchers: [{}] },
    { ...before, externalServiceEntries: [external] }]) assert.throws(() => trade.emptyCart(prior));
  assert.equal(trade.verifyCart(cart, trade.emptyCart(before)).persisted, true);
  for (const change of [{ code: 'other' }, { hasTradeIn: false }, { hasTradeUp: true }, { entries: [line, line] },
    { entries: [{ ...line, quantity: 2 }] }, { entries: [{ ...line, product: { code: 'OTHER' } }] },
    { externalServiceEntries: [] }, { totalPrice: { currencyIso: 'USD', value: 100 } }]) {
    assert.throws(() => trade.verifyCart({ ...cart, ...change }, before.code));
  }
  for (const change of [{ serviceType: 'TRADE_UP' }, { serviceProduct: { code: 'different' } },
    { orderEntry: { ...line, entryNumber: 1 } }, { orderEntry: { ...line, product: { code: 'OTHER' } } }]) {
    assert.throws(() => trade.verifyCart({ ...cart, externalServiceEntries: [{ ...external, ...change }] }, before.code));
  }
});

test('Offline Galaxy Canje selection requires the device, condition, valid identifier and explicit consent', async () => {
  const source = fs.readFileSync('flows/mx/dstPdpTrade.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace('export async function', 'async function');
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ offline: true });
    const variant = { prepareMxUltraBcPdp: async () => ({ add: page.locator('#add') }) };
    const flow = new Function('expect', 'trade', 'variant', 'process',
      source + '\nreturn { openGalaxyCanje, confirmGalaxyCanje };')(expect, trade, variant, { env });
    await page.setContent(`
      <div class="product__tradein_option">Galaxy Canje
        <a class="js-tradein-popup" onclick="document.querySelector('section').hidden=false">Cotizar</a>
        <span hidden>GALAXY A01 CORE Eliminar</span></div>
      <section class="trade-in-popup-v3" hidden><div class="trade-in-popup-v3__step--show">
        <div id="device"><a>Samsung</a><a>GALAXY A01 CORE</a><a>16GB</a><a>Red</a>
          <p hidden>Samsung | GALAXY A01 CORE | 16GB | Red</p><button>Continuar</button></div>
        <div id="condition" hidden><label>Sí</label><button disabled>Continuar</button></div>
        <div class="trade-in-popup-v3__imei" hidden><input class="text-field-v2__input">
          <p hidden>El IMEI es válido</p><label class="checkbox-v2__label"><input type="checkbox"
          class="checkbox-v2__input">Acepto</label><button disabled>Confirmar</button></div>
      </div></section><button id="add">Agregar</button>`);
    await page.evaluate(() => {
      const one = selector => document.querySelector(selector);
      const reveal = (from, to) => { one(from).hidden = true; one(to).hidden = false; };
      let choices = 0;
      for (const option of document.querySelectorAll('#device a')) {
        option.onclick = () => { if (++choices === 4) one('#device p').hidden = false; };
      }
      one('#device button').onclick = () => reveal('#device', '#condition');
      one('#condition label').onclick = () => { one('#condition button').disabled = false; };
      one('#condition button').onclick = () => reveal('#condition', '.trade-in-popup-v3__imei');
      one('.text-field-v2__input').onchange = e => { if (e.target.value.length === 15) one('.trade-in-popup-v3__imei p').hidden = false; };
      one('.checkbox-v2__input').onchange = e => { one('.trade-in-popup-v3__imei button').disabled = !e.target.checked; };
      one('.trade-in-popup-v3__imei button').onclick = () => reveal('section', '.product__tradein_option span');
    });
    const simulated = { goto: async () => ({ status: () => 200 }), url: () => trade.pdp, locator: page.locator.bind(page) };
    const { dialog, offer } = await flow.openGalaxyCanje(simulated);
    await flow.confirmGalaxyCanje(dialog, offer);
    assert.equal(await dialog.count(), 0);
  } finally { await browser.close(); }
});
