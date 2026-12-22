const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { getPeQstConfig } = require('../../config/markets/pe');
const { plan } = require('../../utils/samRunner.cjs');
const { interactiveHomeLogin, isHome, watchHomeLogin } = require('../../flows/pe/qstHomeLogin.cjs');

test('PE Home sign-in requires a local single S2 login test with capture and payments disabled', () => {
  const run = plan(['sam', 'SAM-25055', '--env=S2', '--headed'], { PE_QST_HOME_LOGIN: 'interactive' });
  const env = { ...run.env, AUTH_MARKET_LEASE: 'fixture', AUTH_MARKET_LEASE_MARKET: 'pe', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2' };
  const cfg = getPeQstConfig(env);
  const info = { title: 'SAM-25055 Login Home page', retry: 0, repeatEachIndex: 0 };
  assert.equal(interactiveHomeLogin(cfg, info, {}), false);
  assert.equal(interactiveHomeLogin(cfg, info, env), true);
  assert.equal(env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
  for (const patch of [{ TEST_MARKET: 'CO' }, { PE_QST_TARGET_IDS: 'SAM-25055,SAM-25057' },
    { AUTH_MARKET_LEASE_MARKET: 'co' }, { PW_TRACE: '1' }, { PW_VIDEO: '1' }, { CI: '1' },
    { ALLOW_PROFILE_WRITE: '1' }, { ALLOW_ORDER_SUBMIT: '1' }, { BROWSER_MODE: 'headless' }]) {
    assert.throws(() => interactiveHomeLogin(cfg, info, { ...env, ...patch }), /BLOCKED/);
  }
  assert.equal(isHome(new URL('https://stg2.shop.samsung.com/co/')), false);
});

test('PE requires the expected identity on the returned Home and rejects stale or cross-market proof', async () => {
  const page = new EventEmitter();
  const home = 'https://stg2.shop.samsung.com/pe/';
  const email = 'qa@example.invalid';
  let url = home;
  const main = { url: () => url };
  page.mainFrame = () => main;
  page.url = main.url;
  const proof = watchHomeLogin(page, email);
  function navigate(next) { url = next; page.emit('framenavigated', main); }
  function start(code) {
    const request = { method: () => 'GET', frame: () => main,
      url: () => 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' + code + '/users/current' };
    page.emit('request', request);
    return async uid => {
      page.emit('response', { request: () => request, status: () => 200, json: async () => ({ uid }) });
      await new Promise(resolve => setImmediate(resolve));
    };
  }
  const old = start('pe');
  navigate('https://account.samsung.com/iam/sign-in');
  navigate(home);
  await old(email);
  await start('co')(email);
  assert.equal(proof.authenticatedHome(), false);
  await start('pe')('other@example.invalid');
  assert.equal(proof.authenticatedHome(), false);
  assert.equal(proof.diagnostics().state, 'different-user');
  const pending = start('pe');
  navigate(home);
  assert.equal(proof.authenticatedHome(), false);
  await pending(email);
  assert.equal(proof.authenticatedHome(), true);
  navigate(home);
  assert.equal(proof.authenticatedHome(), true);
  const delayed = start('pe');
  page.emit('request', { isNavigationRequest: () => true, frame: () => main });
  await delayed(email);
  assert.equal(proof.authenticatedHome(), false);
  navigate(home);
  assert.equal(proof.authenticatedHome(), false);
  assert.equal(proof.diagnostics().state, 'home-navigation');
  assert.equal(proof.diagnostics().atHome, true);
  const refresh = start('pe');
  assert.equal(proof.diagnostics().state, 'identity-pending');
  assert.equal(proof.authenticatedHome(), false);
  await refresh(email);
  assert.equal(proof.authenticatedHome(), true);
  const second = start('pe');
  await second('anonymous');
  assert.equal(proof.diagnostics().state, 'not-registered');
  assert.doesNotMatch(JSON.stringify(proof.diagnostics()), /@|https:|anonymous/);
  assert.equal(proof.authenticatedHome(), false);
  await start('pe')(email);
  assert.equal(proof.authenticatedHome(), true);
  navigate(home + 'cart');
  assert.equal(proof.authenticatedHome(), false);
  proof.stop();
});
