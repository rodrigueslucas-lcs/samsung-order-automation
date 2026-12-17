const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');

for (const id of ['SAM-25009', 'SAM-24997', 'SAM-25007']) test('MX ' + id + ' is a single direct S2 payment with both opt-ins', () => {
  const env = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1', DST_DIRECT_ORDER_ID: id };
  const direct = ['sam', id, '--env=S2', '--headless'];
  const run = plan(direct, env);
  assert.equal(run.env.DST_DIRECT_ORDER_ID, id);
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '1');
  assert.ok(run.command.includes('--retries=0'));
  for (const blocked of [
    plan(['sam', id], env), plan(['sam', id, '--env=S1'], env), plan([...direct, '--list'], env),
    plan(direct, { ...env, ALLOW_ORDER_SUBMIT: '0' }), plan(direct, { ...env, ALLOW_PAYMENT_SUBMIT: '0' }),
    plan(['dst', '--market=mx', '--env=S2'], env),
  ]) {
    assert.equal(blocked.env.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(blocked.env.ALLOW_PAYMENT_SUBMIT, '0');
    assert.equal(blocked.env.DST_DIRECT_ORDER_ID, '');
  }
});
