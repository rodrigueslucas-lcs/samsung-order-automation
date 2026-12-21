const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { getEppConfig } = require('../../config/markets/epp');
const { plan } = require('../../utils/samRunner.cjs');
const { assertLoginRun, isProgramme, isHome, blockMutation, watchLogin } = require('../../flows/smb/dstEppLogin.cjs').forMarket('CO');

const cfg = getEppConfig('CO', { ENVIRONMENT: 'S2', CO_EPP_PROGRAM: 'co_epp_agre' });
const home = cfg.rootUrl.href;
const account = 'https://account.samsung.com/iam/sign-in';
const identity = 'buyer@example.invalid';
const current = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co_epp_agre/users/current';
const access = current + '/checkAccess';

test('SAM exposes the CO login signal only to the targeted S2 headed execution, never to discovery', () => {
  const select = (...flags) => plan(['sam', 'SAM-24926', ...flags], { DST_DIRECT_LOGIN_ID: 'SAM-24926' });
  const run = select('--env=S2', '--headed');
  assert.equal(run.cases.length, 1);
  assert.equal(run.cases[0].spec, 'tests/markets/co/dst/epp/login.spec.js');
  assert.equal(run.env.DST_DIRECT_LOGIN_ID, 'SAM-24926');
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '0');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(run.env.ALLOW_PROFILE_WRITE, '0');
  assert.ok(run.command.includes('--trace=off'));
  for (const flags of [['--env=S2', '--headless'], ['--env=S2', '--headed', '--list'], ['--env=S1', '--headed']]) {
    assert.equal(select(...flags).env.DST_DIRECT_LOGIN_ID, '');
  }
});

test('CO EPP login requires the exact direct signal, independent leases and local S2 headed scope', () => {
  const env = {
    TEST_MARKET: 'CO', TEST_STORE: 'EPP', TEST_SUITE: 'DST', DST_PRIORITY: 'P2',
    ENVIRONMENT: 'S2', DST_ENVIRONMENT: 'S2', DST_DIRECT_LOGIN_ID: 'SAM-24926', BROWSER_MODE: 'headed',
    AUTH_MARKET_LEASE: 'market', AUTH_MARKET_LEASE_MARKET: 'co', AUTH_MARKET_LEASE_ENVIRONMENT: 'S2',
    EPP_LEASE_TOKEN: 'programme',
  };
  const info = { title: 'SAM-24926 Epp Login', retry: 0, repeatEachIndex: 0 };
  assertLoginRun(cfg, info, env);
  for (const patch of [
    { DST_DIRECT_LOGIN_ID: '' }, { DST_DIRECT_LOGIN_ID: 'SAM-24927' }, { BROWSER_MODE: 'headless' },
    { TEST_STORE: 'BASE_STORE' }, { TEST_MARKET: 'MX' }, { TEST_SUITE: 'P1/QST' }, { DST_PRIORITY: 'P1' },
    { ENVIRONMENT: 'S1' }, { DST_ENVIRONMENT: 'S1' }, { AUTH_MARKET_LEASE: '' }, { AUTH_MARKET_LEASE_MARKET: 'mx' },
    { AUTH_MARKET_LEASE_ENVIRONMENT: 'S1' }, { EPP_LEASE_TOKEN: '' }, { EPP_LEASE_TOKEN: 'market' },
    { ALLOW_PROFILE_WRITE: '1' }, { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' },
    { CI: '1' }, { JENKINS_URL: 'ci' }, { PWDEBUG: '1' }, { PW_TRACE: '1' }, { PW_VIDEO: '1' },
  ]) assert.throws(() => assertLoginRun(cfg, info, { ...env, ...patch }), /BLOCKED/);
  for (const patch of [
    { environment: 'S1' }, { market: 'CL' }, { program: 'alianzas_co' }, { authSlot: 'second' },
    { apiSite: 'co' }, { rootUrl: new URL('/co/', home) }, { programPolicy: { allowAutomaticRetry: false } },
  ]) assert.throws(() => assertLoginRun({ ...cfg, ...patch }, info, env), /BLOCKED/);
  for (const patch of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-24927 Other' }]) {
    assert.throws(() => assertLoginRun(cfg, { ...info, ...patch }, env), /BLOCKED/);
  }
});

test('only the programme Home is a valid destination, with no cart, activation, payment or order writes', () => {
  assert.ok(isHome(home));
  assert.ok(isProgramme(home + 'auth/multistore'));
  for (const path of ['auth/multistore', 'registration', 'p/SKU', 'cart', '#login']) assert.ok(!isHome(home + path));
  for (const url of [home.replace('stg2.', ''), home.replaceAll('co_epp_agre', 'alianzas_co'), new URL('/co/', home)]) {
    assert.ok(!isProgramme(url));
    assert.ok(!isHome(url));
  }
  for (const path of ['/orders', '/payments', '/addresses', '/carts', '/multistore/registration']) {
    assert.equal(blockMutation('POST', current + path), true);
  }
  const callback = current.replace('/users/current', '/login/return');
  assert.equal(blockMutation('POST', callback), false);
  assert.equal(blockMutation('POST', callback.replace('co_epp_agre', 'co')), true);
  assert.equal(blockMutation('GET', access), false);
});

function fixture() {
  const page = new EventEmitter();
  let url = home;
  const main = { url: () => url };
  page.mainFrame = () => main;
  page.url = main.url;
  const proof = watchLogin(page, cfg, identity);
  const navigate = target => { url = target; page.emit('framenavigated', main); };
  function start(path, frame = main) {
    const request = { method: () => 'GET', frame: () => frame, url: () => path };
    page.emit('request', request);
    return (body, status = 200) => page.emit('response', {
      url: () => path, request: () => request, status: () => status, json: async () => body,
    });
  }
  const signIn = () => { navigate(account); proof.sawAccountForm(); navigate(home); };
  return { page, proof, navigate, start, signIn };
}

test('only a new same-frame registered user and checkAccess pair after the account form can prove Home', async () => {
  const { page, proof, start, signIn, navigate } = fixture();
  assert.throws(() => proof.sawAccountForm(), /ACCOUNT_FORM_REQUIRED/);
  const previous = start(current);
  signIn();
  previous({ uid: identity });
  start(access)({ canAccess: true });
  start(current, {})({ uid: identity });
  start(current.replace('co_epp_agre', 'co'))({ uid: identity });
  start(current.replace('s2-', 's1-'))({ uid: identity });
  assert.equal(await proof.accepted(), false);
  start(current)({ uid: identity });
  assert.equal(await proof.accepted(), true);
  navigate(home + 'p/SKU');
  assert.equal(await proof.accepted(), false);
  navigate(home);
  assert.equal(await proof.accepted(), false);
  proof.stop();
  for (const event of ['framenavigated', 'request', 'response']) assert.equal(page.listenerCount(event), 0);
});

test('wrong account, stale replies, missing entitlement and failed reads invalidate CO EPP proof', async () => {
  const { proof, start, signIn } = fixture();
  signIn();
  const slow = start(current);
  start(current)({ uid: 'other' });
  slow({ uid: identity });
  start(access)({ canAccess: true });
  assert.equal(await proof.accepted(), false);
  start(current)({ uid: 'anonymous', email: identity });
  assert.equal(await proof.accepted(), false);
  start(current)({ uid: identity });
  assert.equal(await proof.accepted(), true);
  start(access)({ canAccess: false });
  assert.equal(await proof.accepted(), false);
  start(access)({ canAccess: true }, 403);
  assert.equal(await proof.accepted(), false);
  start(access)({ canAccess: true });
  const pending = start(current);
  assert.equal(await proof.accepted(), false);
  pending({ uid: identity }, 500);
  assert.equal(await proof.accepted(), false);
});

test('a Samsung Account security denial cannot be converted to a successful programme return', async () => {
  const { navigate, proof, start } = fixture();
  navigate(account);
  proof.sawAccountForm();
  assert.throws(() => proof.sawAccountForm(), /ACCOUNT_FORM_REQUIRED/);
  navigate('https://account.samsung.com/iam/blocked');
  navigate(home);
  start(current)({ uid: identity });
  start(access)({ canAccess: true });
  assert.throws(() => proof.assertAllowed(), /REJECTED_NO_RETRY/);
  assert.equal(await proof.accepted(), false);
});

test('MX pymesmx is isolated from CO and needs a direct local login', () => {
  const login = require('../../flows/smb/dstEppLogin.cjs').forMarket('MX');
  const mx = getEppConfig('MX', { ENVIRONMENT: 'S2', MX_EPP_PROGRAM: 'pymesmx' });
  const run = plan(['sam', 'SAM-25017', '--env=S2', '--headed'], {});
  const env = { ...run.env, AUTH_MARKET_LEASE:'market', AUTH_MARKET_LEASE_MARKET:'mx',
    AUTH_MARKET_LEASE_ENVIRONMENT:'S2', EPP_LEASE_TOKEN:'programme' };
  const info = { title: 'SAM-25017 Epp Login' };
  assert.equal(env.DST_DIRECT_LOGIN_ID, login.id);
  assert.equal(env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
  login.assertLoginRun(mx, info, env);
  assert.throws(() => login.assertLoginRun(cfg, info, env));
  assert.throws(() => login.assertLoginRun(mx, info, { ...env, DST_DIRECT_LOGIN_ID:'SAM-24926' }));
  assert.ok(login.isHome(mx.rootUrl));
  assert.ok(!login.isHome(home));
  assert.equal(login.blockMutation('POST', current.replace('/users/current', '/login/return')), true);
  assert.equal(login.blockMutation('POST', current.replace('co_epp_agre','pymesmx').replace('/users/current', '/login/return')), false);
});

test('login failure evidence distinguishes the landing page, identity and entitlement without copying values', async () => {
  const { proof, start, signIn, navigate } = fixture();
  signIn();
  start(current)({ uid: identity });
  start(access)({ canAccess: false });
  assert.equal(await proof.accepted(), false);
  assert.deepEqual(proof.diagnostic(), { destination: 'HOME', formSeen:true, rejected:false, pending:0,
    registered:true, entitlement:false, reason:'EPP_ENTITLEMENT_NOT_PROVEN' });
  navigate(home+'registration?value=private');
  assert.equal(proof.diagnostic().destination,'PROGRAMME_OTHER');
  assert.equal(JSON.stringify(proof.diagnostic()).includes('private'),false);
  assert.equal(proof.diagnostic().registered,false);
  proof.stop();
});

test('programme API failures are counted without recording URLs or accepting an unproven Home', async () => {
  const { page, proof, navigate } = fixture();
  const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/config?private=redacted';
  const emit = url => {
    page.emit('console', { type: () => 'error', text: () => url + ' blocked by CORS policy' });
    page.emit('requestfailed', { method: () => 'GET', url: () => url, resourceType: () => 'fetch' });
  };
  emit('https://unrelated.example/private');
  emit(api);
  navigate(account);
  emit(api);
  const state = proof.diagnostic();
  assert.equal(state.apiCorsErrors, 1);
  assert.equal(state.apiReadFailures, 1);
  assert.equal(JSON.stringify(state).includes('private'), false);
  assert.equal(await proof.accepted(), false);
  proof.stop();
  for (const event of ['console', 'requestfailed']) assert.equal(page.listenerCount(event), 0);
});
