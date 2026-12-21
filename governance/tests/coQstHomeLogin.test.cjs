const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { getCoQstConfig } = require('../../config/markets/co');
const { plan } = require('../../utils/samRunner.cjs');
const { interactiveHomeLogin, isHome, isAccount, watchHomeLogin } = require('../../flows/co/qstHomeLogin.cjs');

const home = 'https://stg2.shop.samsung.com/co/';
const account = 'https://account.samsung.com/iam/sign-in';
const endpoint = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/users/current';

test('CO preserves its campaign gate and restricts fresh login to a direct, headed, leased SAM run', () => {
  const run = plan(['sam', 'SAM-24873', '--env=S2', '--headed'], { CO_QST_HOME_LOGIN: 'interactive' });
  const env = { ...run.env, AUTH_MARKET_LEASE: 'fixture', AUTH_MARKET_LEASE_MARKET: 'co', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2' };
  const cfg = getCoQstConfig(env);
  const info = { title: 'SAM-24873 Login Home page', retry: 0, repeatEachIndex: 0 };
  assert.equal(interactiveHomeLogin(cfg, info, {}), false);
  assert.equal(interactiveHomeLogin(cfg, info, env), true);
  assert.ok(run.command.includes('--trace=off'));
  for (const patch of [
    { CO_QST_HOME_LOGIN: 'other' }, { BROWSER_MODE: 'headless' }, { CI: '1' }, { JENKINS_URL: 'ci' },
    { TEST_STORE: 'EPP' }, { TEST_SUITE: 'DST' }, { TEST_MARKET: 'MX' }, { CO_QST_TARGET_IDS: 'SAM-24873,SAM-24874' },
    { AUTH_MARKET_LEASE: '' }, { AUTH_MARKET_LEASE_MARKET: 'mx' }, { AUTH_MARKET_LEASE_ENVIRONMENT: 'S1' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' }, { ALLOW_PROFILE_WRITE: '1' },
    { PW_VIDEO: '1' }, { PW_TRACE: '1' }, { PWDEBUG: '1' },
  ]) assert.throws(() => interactiveHomeLogin(cfg, info, { ...env, ...patch }), /BLOCKED/);
  for (const patch of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-24874 Other' }]) {
    assert.throws(() => interactiveHomeLogin(cfg, { ...info, ...patch }, env), /BLOCKED/);
  }
  for (const patch of [{ environment: 'S1' }, { baseUrl: new URL(home.replace('stg2.', '')) }, { setupUrl: cfg.baseUrl }]) {
    assert.throws(() => interactiveHomeLogin({ ...cfg, ...patch }, info, env), /BLOCKED/);
  }
});

test('CO accepts only the Samsung Account route and the exact staging Home', () => {
  assert.ok(isHome(new URL(home)));
  assert.ok(isAccount(new URL(account)));
  for (const path of ['cart', 'guestlogin/checkout', '?step=checkout', '#login']) assert.ok(!isHome(new URL(home + path)));
  for (const url of [home.replace('/co/', '/mx/'), home.replace('stg2.', ''), home.replace('stg2.', 'stg.')]) {
    assert.ok(!isHome(new URL(url)));
  }
  for (const url of [account.replace('account.', 'other.'), account.replace('sign-in', 'error'),
    account.replace('sign-in', 'blocked'), account.replace('/iam/', '/other/')]) assert.ok(!isAccount(new URL(url)));
});

function scenario() {
  const page = new EventEmitter();
  let url = home;
  const main = { url: () => url };
  page.url = main.url;
  page.mainFrame = () => main;
  const proof = watchHomeLogin(page);
  function navigate(next) { url = next; page.emit('framenavigated', main); }
  function start(route = endpoint, method = 'GET', frame = main) {
    const request = { url: () => route, method: () => method, frame: () => frame };
    page.emit('request', request);
    return async (body = { uid: 'buyer' }, status = 200) => {
      page.emit('response', { request: () => request, status: () => status, json: async () => body });
      await new Promise(resolve => setImmediate(resolve));
    };
  }
  return { page, proof, navigate, start };
}

test('CO requires a fresh main-frame identity response initiated on Home after Samsung Account', async () => {
  const { page, proof, navigate, start } = scenario();
  const old = start();
  await start()();
  assert.ok(!proof.authenticatedHome());
  page.emit('framenavigated', { url: () => account });
  assert.ok(!proof.accountReached());
  navigate(account);
  const early = start();
  navigate(home);
  await old();
  await early();
  await start(endpoint.replace('/co/', '/pe/'))();
  await start(endpoint, 'POST')();
  await start(endpoint, 'GET', {})();
  await start()({ uid: 'buyer' }, 403);
  assert.ok(!proof.authenticatedHome());
  await start()();
  assert.ok(proof.authenticatedHome());
  navigate(home + 'cart');
  assert.ok(!proof.authenticatedHome());
  proof.stop();
  for (const event of ['request', 'response', 'framenavigated']) assert.equal(page.listenerCount(event), 0);
});

test('CO invalidates previous proof on anonymous, delayed and failed current-user reads', async () => {
  const { proof, navigate, start } = scenario();
  navigate(account);
  navigate(home);
  const delayed = start();
  await start()({ uid: 'anonymous' });
  await delayed();
  assert.ok(!proof.authenticatedHome());
  await start()();
  assert.ok(proof.authenticatedHome());
  await start()({ uid: 'buyer' }, 500);
  assert.ok(!proof.authenticatedHome());
  await start()({ uid: 'buyer', guest: true });
  assert.ok(!proof.authenticatedHome());
});
