const test = require('node:test');
const assert = require('node:assert/strict');
const tracking = require('../../utils/dstEppTrackOrder.cjs');

const programmes = {
  MX: ['SAM-25050', 'pymesmx'], PE: ['SAM-25143', 'pe_membership_vip'],
  CO: ['SAM-24958', 'co_epp_agre'], CL: ['SAM-24869', 'alianzas'],
};
const shop = 'https://stg2.shop.samsung.com';
const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/';
const request = (url, method = 'GET') => ({ url: () => url, method: () => method });
const response = (req, success = true) => ({ request: () => req, ok: () => success });
const runId = '01234567-89ab-4cde-8abc-def012345678';
const started = Date.parse('2026-12-22T10:00:00.000Z');

for (const [market, [id, program]] of Object.entries(programmes)) {
  const root = shop + '/' + market.toLowerCase() + '/multistore/' + program + '/' + program + '/';
  const config = { market, program, environment: 'S2', authSlot: 'primary', sku: 'TEST-SKU',
    rootUrl: new URL(root), cartUrl: new URL(root + 'cart') };
  const scope = tracking.routeFor(config, id);
  const endpoint = api + program + '/guest/';
  const send = request(endpoint + 'sendOrderOtp', 'POST');
  const search = request(endpoint + 'trackOrderAuthenticate', 'POST');
  const order = market + '261222-12345678';
  const confirmed = { market, environment: 'S2', status: 'CONFIRMED', runId, kind: 'card',
    at: new Date(started + 1000).toISOString(), orderCode: order + '_1' };

  test(id + ' only accepts the operational FIRST programme and its independent lookup', () => {
    assert.equal(scope.orders, root + 'mypage/orders');
    for (const delta of [
      { environment: 'S1' }, { authSlot: 'second' }, { apiSite: market.toLowerCase() },
      { rootUrl: new URL(shop + '/' + market.toLowerCase() + '/') }, { program: 'other' },
      { cartUrl: new URL(shop + '/cl/cart') }, { sku: '.*' },
    ]) assert.throws(() => tracking.routeFor({ ...config, ...delta }, id), /BLOCKED/);
    assert.throws(() => tracking.routeFor(config, 'SAM-24829'), /BLOCKED/);
    const guard = tracking.lookupGuard(scope);
    assert.equal(guard.allow(request(tracking.bootstrap), true), true);
    assert.equal(guard.allow(request(scope.orders), true), true);
    for (const url of [shop + '/' + market.toLowerCase() + '/mypage/orders',
      root + 'cart', root + 'mypage/order/' + order, 'https://account.samsung.com/', 'https://shop.samsung.com/']) {
      const other = tracking.lookupGuard(scope);
      assert.equal(other.allow(request(url), true), false);
      assert.throws(() => other.ready(), /NO_RETRY/);
    }
  });

  test(id + ' requires matching confirmed evidence from this run, timestamp and split', () => {
    function verify(record, supplied = confirmed) {
      return tracking.confirmedOrder(scope, runId, started, record, supplied, started + 2000);
    }
    assert.equal(verify(confirmed), order);
    const transfer = { ...confirmed, kind: 'transfer', orderCode: order };
    assert.equal(verify(transfer, transfer), order);
    assert.throws(() => verify(null), /NO_RETRY/);
    assert.throws(() => verify(confirmed, order), /NO_RETRY/);
    for (const delta of [
      { status: 'SUBMITTING' }, { status: 'CANCELLED' }, { environment: 'S1' }, { kind: 'cash' },
      { orderCode: 'ZZ261222-12345678' }, { orderCode: order + '_2' }, { runId: 'previous' },
      { program: 'other' }, { market: 'ZZ' }, { at: new Date(started - 1).toISOString() },
      { at: new Date(started + 3000).toISOString() },
    ]) {
      const changed = { ...confirmed, ...delta };
      assert.throws(() => verify(changed), /NO_RETRY/);
      assert.throws(() => verify(confirmed, changed), /NO_RETRY/);
    }
    assert.match('Pedido # ' + order, tracking.exactOrder(order));
    for (const unrelated of [order + '5', 'A' + order, order + '_2']) {
      assert.doesNotMatch(unrelated, tracking.exactOrder(order));
    }
  });

  test(id + ' accepts one OTP request then one lookup bound to their exact successful responses', () => {
    const gate = tracking.lookupGuard(scope);
    assert.throws(() => gate.arm('trackOrderAuthenticate'), /NO_RETRY/);
    gate.arm('sendOrderOtp');
    assert.equal(gate.allow(send), true);
    assert.equal(gate.matches(response(search)), false);
    assert.throws(() => gate.arm('trackOrderAuthenticate'), /NO_RETRY/);
    gate.accepted(response(send));
    assert.throws(() => gate.arm('sendOrderOtp'), /NO_RETRY/);
    gate.arm('trackOrderAuthenticate');
    assert.equal(gate.allow(search), true);
    gate.accepted(response(search));
    gate.ready();
    assert.equal(gate.allow(request(root + 'mypage/order/' + order), true), true);
    assert.throws(() => gate.arm('trackOrderAuthenticate'), /NO_RETRY/);
    assert.equal(gate.allow(search), false);
    assert.throws(() => gate.ready(), /NO_RETRY/);
  });

  test(id + ' does not send credentials to Base Store, a different API or a financial endpoint', () => {
    for (const url of [
      api + market.toLowerCase() + '/guest/sendOrderOtp',
      endpoint.replace('s2-smb-', 's1-smb-') + 'sendOrderOtp',
      api + program + '/users/current/orders', endpoint + 'trackOrderAuthenticate',
      endpoint + 'sendOrderOtp/retry', endpoint + 'sendOrderOtp/../checkout',
    ]) {
      const gate = tracking.lookupGuard(scope);
      gate.arm('sendOrderOtp');
      assert.equal(gate.allow(request(url, 'POST')), false);
      assert.throws(() => gate.ready(), /NO_RETRY/);
    }
    const gate = tracking.lookupGuard(scope);
    gate.arm('sendOrderOtp');
    assert.equal(gate.allow(send), true);
    assert.throws(() => gate.accepted(response(send, false)), /NO_RETRY/);
    assert.throws(() => gate.arm('sendOrderOtp'), /NO_RETRY/);
    assert.equal(gate.allow(send), false);
  });
}
