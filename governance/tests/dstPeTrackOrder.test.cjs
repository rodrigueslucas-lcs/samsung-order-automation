const { test } = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { scope } = require('../../utils/peCardOrderAttempt.cjs');
const { newInbox, checkInbox, singleSubmit } = require('../../flows/pe/dstTrackGuard.cjs');

const id = 'SAM-25102';
const env = { ALLOW_ORDER_SUBMIT:'1', ALLOW_PAYMENT_SUBMIT:'1', DST_DIRECT_ORDER_ID:id };
const direct = ['sam', id, '--env=S2', '--headless'];

test('PE track order requires a direct, single S2 case and both submit permissions', () => {
  const allowed = plan(direct, env);
  assert.equal(allowed.env.DST_DIRECT_ORDER_ID, id);
  assert.equal(allowed.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(allowed.env.ALLOW_ORDER_SUBMIT, '1');
  assert.equal(allowed.env.ALLOW_PROFILE_WRITE, '0');
  assert.ok(allowed.command.includes('--retries=0'));
  for (const blocked of [
    plan(['sam', id], env), plan(['sam', id, '--env=S1'], env), plan([...direct, '--list'], env),
    plan(direct, { ...env, ALLOW_ORDER_SUBMIT:'0' }), plan(direct, { ...env, ALLOW_PAYMENT_SUBMIT:'0' }),
    plan(['dst', '--market=pe', '--env=S2'], env),
  ]) {
    assert.equal(blocked.env.DST_DIRECT_ORDER_ID, '');
    assert.equal(blocked.env.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(blocked.env.ALLOW_PAYMENT_SUBMIT, '0');
  }
  for (const ids of [id + ',' + id, id + ',SAM-25101']) {
    assert.equal(executionPlan(['PE', '--store', 'BASE_STORE', '--priority', 'P2', '--ids', ids],
      { ...env, DST_ENVIRONMENT:'S2' }, { directId:id }).submit, false);
  }
  const config = { environment:'S2', baseUrl:'https://stg2.shop.samsung.com/pe/' };
  assert.notEqual(scope(config, id), scope(config, 'SAM-25101'));
  assert.throws(() => scope({ environment:'S1', baseUrl:'https://stg.shop.samsung.com/pe/' }, id));
});

test('PE tracking inbox must be fresh, isolated and still selected at the expected origin', () => {
  const alias = newInbox();
  const origin = 'https://www.mailinator.com';
  checkInbox(alias, alias, origin);
  assert.ok((alias + '@mailinator.com').length <= 40);
  assert.throws(() => checkInbox(alias, newInbox(), origin));
  assert.throws(() => checkInbox(alias, alias, origin + '.invalid'));
  assert.throws(() => checkInbox('other', 'other', origin));
});

test('PE sandbox card must match the S2 native method and a single held submission', () => {
  const url = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/anonymous/carts/cart/paymentmodes/pe-mercadoCC/submitOrder';
  const valid = { testUserEmailId:'qa@testuser.com', paymentModeCode:'pe-mercadoCC', submitOrderEnabled:true };
  const route = (guard, body, target = url) => guard.route({
    request:() => ({ method:() => 'POST', url:() => target, postDataJSON:() => body }),
    continue:() => true, abort:() => false,
  });
  const guard = singleSubmit();
  assert.equal(route(guard, valid), false);
  assert.throws(guard.assertSent);
  guard.arm();
  assert.equal(route(guard, valid, url.replace('s2-', 's1-')), false);
  assert.equal(route(guard, valid, url.replace('/pe/', '/cl/')), false);
  assert.equal(route(guard, valid), true);
  guard.assertSent();
  assert.equal(route(guard, valid), false);
  assert.throws(guard.arm);
  for (const changed of [{ testUserEmailId:'qa@invalid.test' }, { paymentModeCode:'other' }, { submitOrderEnabled:false }]) {
    const rejected = singleSubmit();
    rejected.arm();
    assert.equal(route(rejected, { ...valid, ...changed }), false);
    assert.throws(rejected.assertSent);
    assert.equal(route(rejected, valid), false);
  }
});
