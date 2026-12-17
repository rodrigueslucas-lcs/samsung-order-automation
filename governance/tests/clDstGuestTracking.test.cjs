const { test } = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { singleGuestSubmit } = require('../../flows/cl/dstGuestSubmit.cjs');

const id = 'SAM-24829';
const env = { ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1', DST_DIRECT_ORDER_ID: id };
const single = ['sam', id, '--env=S2', '--headless'];

test('CL guest tracking requires a literal single SAM, explicit S2 and both operator opt-ins', () => {
  const run = plan(single, env);
  assert.equal(run.env.DST_DIRECT_ORDER_ID, id);
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '1');
  assert.equal(run.env.ALLOW_PROFILE_WRITE, '0');
  assert.ok(run.command.includes('--retries=0'));
  for (const blocked of [
    plan(['sam', id], env), plan(['sam', id, '--env=S1'], env),
    plan(single, { ...env, DST_ENVIRONMENT: 'S1' }),
    plan([...single, '--list'], env),
    plan(single, { ...env, ALLOW_ORDER_SUBMIT: '0' }),
    plan(single, { ...env, ALLOW_PAYMENT_SUBMIT: '0' }),
    plan(['dst', '--market=CL', '--env=S2'], env),
  ]) {
    assert.equal(blocked.env.DST_DIRECT_ORDER_ID, '');
    assert.equal(blocked.env.ALLOW_PAYMENT_SUBMIT, '0');
    assert.equal(blocked.env.ALLOW_ORDER_SUBMIT, '0');
  }
  const argv = ['CL', '--store', 'BASE_STORE', '--priority', 'P2', '--ids'];
  const flags = { ...env, DST_ENVIRONMENT:'S2' };
  assert.equal(executionPlan([...argv, id], flags).submit, false);
  for (const ids of [id + ',' + id, id + ',SAM-24795']) {
    assert.equal(executionPlan([...argv, ids], flags, { directId:id }).submit, false);
  }
});

test('CL native Mercado permits one held same-cart sandbox submit, rejecting mismatches and replay', async () => {
  let holds = 0;
  const guard = singleGuestSubmit({ begin() { holds++; } });
  const url = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/cl/users/anonymous/carts/abc/paymentmodes/cl-mercadoCC/submitOrder';
  const prepare = { submitOrderEnabled:true, totalChanged:false, params:[{ key:'testUserEmailId', value:'cl@testuser.com' }] };
  const submit = { paymentModeCode:'cl-mercadoCC', submitOrderEnabled:true };
  const quote = (data, target = url) => guard.observe({ url: () => target.replace('submitOrder', 'details'),
    ok:() => true, json:async () => data });
  const response = target => ({ request:() => ({ method:() => 'POST' }), url:() => target });
  const route = (body, target = url) => guard.route({
    request: () => ({ method: () => 'POST', url: () => target, postDataJSON: () => body }),
    continue: () => true, abort: () => false,
  });
  await assert.rejects(guard.arm(), /sandbox buyer/);
  quote(prepare, url.replace('s2-', 's1-'));
  await assert.rejects(guard.arm(), /sandbox buyer/);
  quote({ ...prepare, params:[] });
  await assert.rejects(guard.arm(), /sandbox buyer/);
  quote({ ...prepare, totalChanged:true });
  await assert.rejects(guard.arm(), /stable quote/);
  quote(prepare);
  assert.equal(guard.matchesSubmit(response(url)), false);
  assert.equal(route(prepare), false);
  assert.equal(route(submit), false);
  await guard.arm();
  assert.equal(holds, 1);
  assert.equal(route(submit, url.replace('abc', 'xyz')), false);
  assert.equal(route({ ...submit, paymentModeCode:'other' }), false);
  assert.equal(route(submit), true);
  assert.equal(route(submit), false);
  assert.equal(guard.sent(), true);
  assert.equal(guard.matchesSubmit(response(url)), true);
  assert.equal(guard.matchesSubmit(response(url.replace('abc', 'xyz'))), false);
  assert.equal(guard.matchesSubmit(response(url.replace('s2-', 's1-'))), false);
  await assert.rejects(guard.arm(), /already armed/);
});
