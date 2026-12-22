const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { chromium } = require('@playwright/test');
const { getClQstConfig } = require('../../config/markets/cl');
const { plan } = require('../../utils/samRunner.cjs');
const { forMarket } = require('../../flows/smb/qstHomeLogin.cjs');
const { verifyHomeMenu, requiredOptions } = require('../../flows/cl/homeAccountMenu.cjs');

test('CL Home requires the exact headed SAM, disabled capture, no writes and an owned S2 lease', () => {
  const login = forMarket('CL');
  const run = plan(['sam', 'SAM-24784', '--env=S2', '--headed'], { CL_QST_HOME_LOGIN: 'interactive' });
  const env = { ...run.env, AUTH_MARKET_LEASE: 'fixture', AUTH_MARKET_LEASE_MARKET: 'cl', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2' };
  const cfg = getClQstConfig(env);
  const info = { title: 'SAM-24784 Login Home page' };
  assert.equal(env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
  assert.equal(login.interactiveHomeLogin(cfg, info, {}), false);
  assert.equal(login.interactiveHomeLogin(cfg, info, env), true);
  for (const change of [{ TEST_MARKET: 'PE' }, { CL_QST_TARGET_IDS: 'SAM-24784,SAM-24785' }, { CI: '1' },
    { PW_TRACE: '1' }, { PW_VIDEO: '1' }, { AUTH_MARKET_LEASE_MARKET: 'mx' }, { ALLOW_PROFILE_WRITE: '1' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { BROWSER_MODE: 'headless' }]) {
    assert.throws(() => login.interactiveHomeLogin(cfg, info, { ...env, ...change }), /CL_HOME_LOGIN/);
  }
});

test('CL Home ignores earlier logins and foreign identity responses and invalidates a reload', async () => {
  const page = new EventEmitter();
  let url = 'https://stg2.shop.samsung.com/cl/';
  const frame = { url: () => url };
  page.mainFrame = () => frame;
  page.url = frame.url;
  const proof = forMarket('CL').watchHomeLogin(page, 'qa@example.invalid');
  const go = next => { url = next; page.emit('framenavigated', frame); };
  async function response(market, uid) {
    const request = { frame: () => frame, method: () => 'GET',
      url: () => 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' + market + '/users/current' };
    page.emit('request', request);
    page.emit('response', { request: () => request, status: () => 200, json: async () => ({ uid }) });
    await new Promise(resolve => setImmediate(resolve));
  }
  await response('cl', 'qa@example.invalid');
  assert.equal(proof.authenticatedHome(), false);
  go('https://account.samsung.com/iam/sign-in');
  go('https://stg2.shop.samsung.com/cl/');
  await response('pe', 'qa@example.invalid');
  assert.equal(proof.authenticatedHome(), false);
  await response('cl', 'other@example.invalid');
  assert.equal(proof.authenticatedHome(), false);
  await response('cl', 'qa@example.invalid');
  go(url);
  assert.equal(proof.authenticatedHome(), true);
  page.emit('request', { frame: () => frame, isNavigationRequest: () => true });
  go(url);
  assert.equal(proof.authenticatedHome(), false);
  proof.stop();
});

test('CL requires all nine visible labels inside the hovered account menu', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const labels = ['Beneficios exclusivos con tu Samsung Account', 'Mi página', 'Mis pedidos', 'Mis Rewards',
      'Lista de deseos', 'Mis productos', 'Cupones', 'Mis suscripciones', 'Cerrar sesión'];
    assert.equal(requiredOptions.length, labels.length);
    await page.setContent('<button onmouseover="document.querySelector(\'nav\').hidden=false">Perfil</button>' +
      '<nav role="menu" class="profile-menu" hidden>' + labels.map(label => '<a>' + label + '</a>').join('') +
      '</nav><footer>Cupones</footer>');
    const refs = { profile: page.getByText('Perfil'), logout: page.getByText('Cerrar sesión') };
    await verifyHomeMenu(page, refs);
    await page.locator('nav a').evaluateAll(links => {
      for (const link of links) {
        const span = document.createElement('span');
        span.textContent = '\n  ' + link.textContent + ' \n';
        link.replaceChildren(span);
      }
    });
    await verifyHomeMenu(page, refs);
    await page.locator('nav a').nth(6).evaluate(el => el.hidden = true);
    await page.locator('nav').evaluate(el => el.insertAdjacentHTML('beforeend', '<a>Cupones vencidos</a>'));
    await assert.rejects(verifyHomeMenu(page, refs), /CL account menu missing coupons/);
  } finally { await browser.close(); }
});
