const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fromQr, emailOf } = require('../../utils/dstSecondIdentity.cjs');

test('SECOND requires one unmasked registered identity with no conflicting email', () => {
  const email = 'qa@example.invalid';
  assert.equal(emailOf({ uid: email.toUpperCase() }), email);
  assert.equal(emailOf({ uid: 'customer', email }), email);
  for (const user of [{}, { uid: 'anonymous', email }, { uid: 'qa***@example.invalid' },
    { uid: 'different@example.invalid', email }]) assert.throws(() => emailOf(user));
});

for (const [market, store, id] of [
  ['MX','EPP','SAM-25031'], ['CO','EPP','SAM-24939'], ['PE','EPP','SAM-25122'], ['CL','EPP','SAM-24849'],
  ['PE','BASE_STORE','SAM-25077'], ['CL','BASE_STORE','SAM-24805'],
]) {
  test(id + ' logout checks the expected QR identity only on direct headed S2 runs', async () => {
    const env = { TEST_MARKET: market, TEST_STORE: store, TEST_SUITE: 'DST', ENVIRONMENT: 'S2',
      DST_ENVIRONMENT: 'S2', BROWSER_MODE: 'headed', DST_DIRECT_LOGIN_ID: id, AUTH_MARKET_LEASE: 'test',
      AUTH_MARKET_LEASE_MARKET: market.toLowerCase(), AUTH_MARKET_LEASE_ENVIRONMENT: 'S2' };
    const calls = [];
    const read = async m => { calls.push(m); return 'second@example.invalid'; };
    for (const patch of [{ TEST_SUITE: 'QST' }, { CI: '1' }, { DST_DIRECT_LOGIN_ID: '' },
      { AUTH_MARKET_LEASE: '' }, { ENVIRONMENT: 'S1' }, { BROWSER_MODE: 'headless' }])
      await assert.rejects(fromQr(market, { ...env, ...patch }, read));
    assert.deepEqual(calls, []);
    assert.equal(await fromQr(market, env, read), 'second@example.invalid');
    if (['CL','PE'].includes(market)) {
      assert.deepEqual(calls, ['mx','co']);
      await assert.rejects(fromQr(market, env, async m => m + '@example.invalid'), /SHARED_SECOND/);
    } else assert.deepEqual(calls, [market.toLowerCase()]);
  });
}

test('PE and CL use the verified shared SECOND with QR or one matching credential pair', async () => {
  const { sharedSecond } = require('../../utils/dstSecondIdentity.cjs');
  const email = 'second@example.invalid';
  const resolve = async () => email;
  const env = { MX_SECOND_SAMSUNG_EMAIL: email, MX_SECOND_SAMSUNG_PASSWORD: 'fixture' };
  for (const market of ['PE', 'CL']) {
    const run = (pair, vars = {}) => sharedSecond(market, pair, vars, resolve);
    assert.deepEqual(await run({}, { SAMSUNG_ACCOUNT_PASSWORD: 'primary' }), { email, password: undefined });
    assert.deepEqual(await run({}, env), { email, password: 'fixture' });
    await assert.rejects(run({ email: 'first@example.invalid' }), /SHARED_SECOND/);
    await assert.rejects(run({ email, password: 'different' }, env), /CONFLICTING_SECOND/);
  }
});
