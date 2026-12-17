const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { scope } = require('../../utils/peCardOrderAttempt.cjs');

const id = 'SAM-25101';
const env = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1', DST_DIRECT_ORDER_ID: id };
const direct = ['sam', id, '--env=S2', '--headless'];

test('PE review receipt is a single direct S2 payment with both opt-ins', () => {
  const run = plan(direct, env);
  assert.equal(run.env.DST_DIRECT_ORDER_ID, id);
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '1');
  assert.ok(run.command.includes('--retries=0'));
  for (const blocked of [
    plan(['sam', id], env), plan(['sam', id, '--env=S1'], env), plan([...direct, '--list'], env),
    plan(direct, { ...env, ALLOW_ORDER_SUBMIT: '0' }), plan(direct, { ...env, ALLOW_PAYMENT_SUBMIT: '0' }),
    plan(['dst', '--market=pe', '--env=S2'], env),
  ]) {
    assert.equal(blocked.env.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(blocked.env.ALLOW_PAYMENT_SUBMIT, '0');
    assert.equal(blocked.env.DST_DIRECT_ORDER_ID, '');
  }
});

test('PE review ledger is separate from home delivery and rejects other stores', () => {
  const cfg = { environment: 'S2', baseUrl: 'https://stg2.shop.samsung.com/pe/' };
  assert.notEqual(scope(cfg, id), scope(cfg, 'SAM-25090'));
  assert.throws(() => scope({ ...cfg, baseUrl: 'https://stg2.shop.samsung.com/co/' }, id));
  assert.throws(() => scope({ environment: 'S1', baseUrl: 'https://stg.shop.samsung.com/pe/' }, id));
});
