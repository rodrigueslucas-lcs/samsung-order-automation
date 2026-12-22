const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { getEppConfig } = require('../../config/markets/epp');
const { plan } = require('../../utils/samRunner.cjs');
const { acquireForSam } = require('../../scripts/run-sam.cjs');
const { classifyEppAccess } = require('../../utils/eppAccessState.cjs');
const { forQst, forMarket } = require('../../flows/smb/dstEppLogin.cjs');

for (const [market, id, program, other] of [
  ['CL', 'SAM-24836', 'alianzas', 'SAM-24840'],
  ['PE', 'SAM-25109', 'pe_membership_vip', 'SAM-25113'],
]) {
  const login = forQst(market);
  const opt = market + '_EPP_QST_LOGIN';
  const selected = { [opt]: 'interactive', QST_DIRECT_EPP_LOGIN_ID: 'stale' };
  const direct = ['sam', id, '--env=S2', '--headed'];
  const info = { title: id + ' EPP Login' };

  test(id + ' requires explicit local S2, headed, single-SAM opt-in', () => {
    const run = plan(direct, selected);
    assert.equal(run.env.QST_DIRECT_EPP_LOGIN_ID, id);
    assert.equal(run.env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
    assert.equal(run.env[market + '_EPP_PROGRAM'], program);
    assert.ok(run.command.includes('--headed') && run.command.includes('--trace=off'));
    for (const flags of [['--headed'], ['--env=S1', '--headed'], ['--env=S2', '--headless'], ['--env=S2', '--debug']]) {
      assert.throws(() => plan(['sam', id, ...flags], selected), /Interactive QST EPP/);
    }
    for (const key of ['CI', 'JENKINS_URL', 'PWDEBUG', 'DEBUG', 'EPP_CI_AUTHORITY_ROOT', 'EPP_AUTH_PREFLIGHT',
      'EPP_SESSION_BUNDLE_FILE', 'AUTH_MARKET_LEASE', 'EPP_LEASE_TOKEN', 'ALLOW_PAYMENT_SUBMIT',
      'ALLOW_ORDER_SUBMIT', 'ALLOW_PROFILE_WRITE']) {
      assert.throws(() => plan(direct, { ...selected, [key]: '1' }), /Interactive QST EPP/);
    }
    for (const args of [[...direct, '--list'], ['sam', other, '--env=S2', '--headed'],
      ['qst', '--market=' + market, '--store=EPP', '--env=S2', '--headed']]) {
      const normal = plan(args, selected);
      assert.equal(normal.env.QST_DIRECT_EPP_LOGIN_ID, undefined);
      assert.equal(normal.env[opt], undefined);
    }
    assert.equal(plan(direct, { QST_DIRECT_EPP_LOGIN_ID: id }).env.QST_DIRECT_EPP_LOGIN_ID, undefined);
    assert.throws(() => forMarket(market), /DST_EPP_LOGIN_MARKET_REQUIRED/);
  });

  test(id + ' acquires both leases and rejects a restored, repeated or unapproved login', () => {
    const run = plan(direct, selected);
    const cfg = getEppConfig(market, run.env);
    const events = [];
    const acquire = (code, environment) => {
      events.push('market');
      const release = () => events.push('release market');
      release.env = { AUTH_MARKET_LEASE: 'market', AUTH_MARKET_LEASE_MARKET: code,
        AUTH_MARKET_LEASE_ENVIRONMENT: environment };
      return release;
    };
    const release = acquireForSam(run, { acquire, acquireEpp: config => {
      assert.equal(config.program, program);
      events.push('programme');
      return { env: { EPP_LEASE_TOKEN: 'programme' }, release: () => events.push('release programme') };
    } });
    const env = { ...run.env, ...release.env };
    login.assertLoginRun(cfg, info, env);
    for (const patch of [{ QST_DIRECT_EPP_LOGIN_ID: other }, { [opt]: 'restored' }, { TEST_SUITE: 'DST' },
      { [market + '_QST_TARGET_IDS']: id + ',' + other }, { AUTH_MARKET_LEASE: '' }, { EPP_LEASE_TOKEN: 'market' },
      { EPP_LEASE_TOKEN: '' }, { CI: '1' }, { EPP_SESSION_BUNDLE_FILE: '1' }, { PW_TRACE: '1' },
      { PW_VIDEO: '1' }, { PLAYWRIGHT_NO_COPY_PROMPT: '' }, { ALLOW_PAYMENT_SUBMIT: '1' }]) {
      assert.throws(() => login.assertLoginRun(cfg, info, { ...env, ...patch }), /BLOCKED/);
    }
    for (const patch of [{ program: 'other' }, { apiSite: 'other' }, { authSlot: 'second' },
      { rootUrl: new URL('/' + market.toLowerCase() + '/', cfg.rootUrl) },
      { programPolicy: { allowAutomaticRetry: true, knownStatus: 'VERIFICATION_CODE_REJECTED' } }]) {
      assert.throws(() => login.assertLoginRun({ ...cfg, ...patch }, info, env), /BLOCKED/);
    }
    assert.throws(() => login.assertLoginRun(cfg, { ...info, retry: 1 }, env), /BLOCKED/);
    release();
    assert.deepEqual(events, ['market', 'programme', 'release programme', 'release market']);
    assert.throws(() => acquireForSam(run, { acquire, acquireEpp() { throw Error('occupied'); } }), /occupied/);
    assert.equal(events.at(-1), 'release market');
  });

  test(id + ' needs matching FIRST and entitlement from the returned Home, not a stored identity', async () => {
    const cfg = getEppConfig(market, { ENVIRONMENT: 'S2' });
    const page = new EventEmitter();
    let url = cfg.rootUrl.href;
    const frame = { url: () => url };
    page.url = frame.url;
    page.mainFrame = () => frame;
    const user = 'fixture@example.invalid';
    const proof = login.watchLogin(page, cfg, user);
    const current = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' + program + '/users/current';
    const emit = (href, body) => {
      const request = { url: () => href, frame: () => frame, method: () => 'GET' };
      page.emit('request', request);
      page.emit('response', { url: request.url, request: () => request, status: () => 200, json: async () => body });
    };
    emit(current, { uid: user });
    emit(current + '/checkAccess', { canAccess: true });
    assert.equal(await proof.accepted(), false);
    url = 'https://account.samsung.com/iam/sign-in';
    page.emit('framenavigated', frame);
    proof.sawAccountForm();
    url = cfg.rootUrl.href;
    page.emit('framenavigated', frame);
    emit(current, { uid: 'anonymous' });
    emit(current + '/checkAccess', { canAccess: true });
    assert.equal(await proof.accepted(), false);
    emit(current, { uid: user });
    emit(current + '/checkAccess', { canAccess: false });
    assert.equal(await proof.accepted(), false);
    emit(current + '/checkAccess', { canAccess: true });
    assert.equal(await proof.accepted(), true);
    url += 'registration';
    page.emit('framenavigated', frame);
    assert.equal(await proof.accepted(), false);
    proof.stop();
    for (const path of ['/registration', '/addresses', '/carts', '/orders', '/payments']) {
      assert.ok(login.blockMutation('POST', current + path));
    }
  });
}

test('PE partner registration remains an entitlement blocker and no verification gate is solved', () => {
  const rootUrl = getEppConfig('PE', { ENVIRONMENT: 'S2' }).rootUrl.href;
  const login = forQst('PE');
  const gate = classifyEppAccess({ rootUrl, url: rootUrl + 'registration', partnerVisible: true,
    codeVisible: true, body: 'Cerrar sesión Partner Code' });
  assert.throws(() => login.assertAccess(gate), /BLOCKED: PE_VIP_MEMBERSHIP_REQUIRED/);
  for (const reason of ['VERIFICATION_CODE_GATE', 'CORPORATE_ACTIVATION_REQUIRED', 'VERIFICATION_CODE_REJECTED']) {
    assert.throws(() => login.assertAccess({ reason }), /BLOCKED/);
  }
});
