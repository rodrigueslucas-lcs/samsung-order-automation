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

test('PE confirmation requires distinct identity, direct S2, both grants and email opt-in', () => {
  const args = ['sam', 'SAM-25100', '--env=S2', '--headless'];
  const allowed = { ...env, VALIDATE_ORDER_EMAIL:'1' };
  assert.equal(plan(args, allowed).env.DST_DIRECT_ORDER_ID, 'SAM-25100');
  for (const key of ['ALLOW_ORDER_SUBMIT','ALLOW_PAYMENT_SUBMIT','VALIDATE_ORDER_EMAIL']) {
    assert.equal(plan(args, { ...allowed, [key]:'0' }).env.ALLOW_PAYMENT_SUBMIT, '0');
  }
  assert.equal(plan([...args,'--list'], allowed).env.ALLOW_ORDER_SUBMIT, '0');
  assert.equal(plan(['sam','SAM-25100','--env=S1'], allowed).env.ALLOW_ORDER_SUBMIT, '0');
  const config = { environment:'S2', baseUrl:'https://stg2.shop.samsung.com/pe/' };
  assert.notEqual(scope(config, 'SAM-25100'), scope(config, id));
});

test('confirmation requires exact order in body, dedicated sender and receipt subject', () => {
  const { checkReceipt } = require('../../flows/smb/dstReceiptMatch.cjs');
  const order = 'PE000000-00000001', from = 'Customer Services Team', subject = '¡Pago confirmado!';
  assert.ok(checkReceipt(order, from, subject, 'Pedido ' + order));
  assert.ok(checkReceipt(order, 'customerservice@shopmail.samsung.com', 'Samsung Confirmación de Orden', 'Número de pedido ' + order));
  assert.ok(!checkReceipt(order, from, 'Confirmación de Orden', ''));
  assert.ok(!checkReceipt(order, from, 'Confirmación de Orden', 'Otro pedido PE000000-00000002'));
  const mx = 'MX000000-00000001';
  const approved = 'Pago Aprobado';
  const body = approved + ' Número de pedido ' + mx;
  assert.ok(checkReceipt(mx, 'customerservice@shopmail.samsung.com', approved, body));
  assert.ok(!checkReceipt(mx, 'Samsung Store', approved, body));
  assert.ok(!checkReceipt(mx, from, approved, mx));
  const acknowledgment = 'Recibimos tu solicitud de compra';
  const co = 'CO000000-00000001';
  assert.ok(checkReceipt(co, from, acknowledgment, acknowledgment + ' Número de pedido ' + co));
  assert.ok(!checkReceipt(co, from, acknowledgment, co));
  assert.ok(!checkReceipt(order, from, acknowledgment, acknowledgment + ' Número de pedido ' + order));
  assert.ok(!checkReceipt(order, from, subject, order + '0'));
  assert.ok(!checkReceipt(order, from, 'OTP', order));
  assert.ok(!checkReceipt(order, from, subject + order, 'No order here'));
  assert.ok(!checkReceipt(order, 'invalid ' + from, subject, order));
});
