const test = require('node:test');
const assert = require('node:assert/strict');
const { isPickupUpdate, matchesContact, assertPickupCart } = require('../../utils/peDstEppPickup.cjs');
const { matchesCollapsed } = require('../../utils/peGuestPickup.cjs');
const { assertReceiptRun } = require('../../utils/dstEppReceipt.cjs');

const program = 'pe_membership_vip';
const rootUrl = new URL('https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/');
const config = { program, market: 'PE', environment: 'S2', authSlot: 'primary', rootUrl, cartUrl: new URL('cart', rootUrl) };
const id = 'SAM-25134';

test('PE EPP pickup requires its own direct S2 run, primary account, both grants and no replay', () => {
  const info = { title: id + ' @dst' };
  const env = { TEST_STORE: 'EPP', TEST_SUITE: 'DST', DST_PRIORITY: 'P2', TEST_MARKET: 'PE',
    DST_ENVIRONMENT: 'S2', ENVIRONMENT: 'S2', DST_DIRECT_ORDER_ID: id, ALLOW_PAYMENT_SUBMIT: '1',
    ALLOW_ORDER_SUBMIT: '1', EPP_RUN_ID: 'a13729a8-9d37-47c3-ae89-5007fb455324' };
  assertReceiptRun(info, config, id, env);
  for (const change of [{ TEST_STORE: 'BASE_STORE' }, { DST_DIRECT_ORDER_ID: 'SAM-25091' },
    { ALLOW_PAYMENT_SUBMIT: '0' }, { ALLOW_ORDER_SUBMIT: '0' }, { EPP_RESUME_PENDING_ORDER: '1' }]) {
    assert.throws(() => assertReceiptRun(info, config, id, { ...env, ...change }), /BLOCKED/);
  }
  for (const change of [{ program: 'pe' }, { authSlot: 'secondary' }, { environment: 'S1' },
    { rootUrl: new URL('https://stg2.shop.samsung.com/pe/') }]) {
    assert.throws(() => assertReceiptRun(info, { ...config, ...change }, id, env), /BLOCKED/);
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-25091 @dst' }]) {
    assert.throws(() => assertReceiptRun({ ...info, ...change }, config, id, env), /BLOCKED/);
  }
});

test('Delivery opened directly requires a matching approved PE contact in the collapsed step', () => {
  const phone = '900000000';
  assert.ok(matchesContact('Teléfono +51 900 000 000', phone));
  assert.ok(matchesContact('900-000-000', '+51' + phone));
  for (const text of ['900 000 001', '9000000001', '1900000000', '9000\n00000', '***000']) {
    assert.ok(!matchesContact(text, phone));
  }
  assert.ok(!matchesContact('', ''));
});

test('PE pickup acknowledgement must be the current EPP cart POST', () => {
  const endpoint = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe_membership_vip/' +
    'users/current/carts/current/deliverymodes/updateDeliveryEntriesStorePickup?lang=es_PE';
  const response = (url, method = 'POST') => ({ url: () => url, request: () => ({ method: () => method }) });
  assert.ok(isPickupUpdate(response(endpoint)));
  assert.ok(!isPickupUpdate(response(endpoint, 'GET')));
  for (const target of [endpoint.replace(program, 'pe'), endpoint.replace('s2-', 's1-'),
    endpoint.replace('carts/current', 'carts/previous'), endpoint.replace('StorePickup', '')]) {
    assert.ok(!isPickupUpdate(response(target)));
  }
});

test('PE EPP pickup requires server evidence on the same paid PEN line and rejects mixed delivery', () => {
  const line = { product: { code: 'TEST' }, quantity: 1 };
  const cart = { code: 'current-cart', entries: [line], totalPrice: { value: 100, currencyIso: 'PEN' } };
  const check = change => assertPickupCart({ ...cart, ...change }, 'TEST', cart.code);
  check({ pickupItemsQuantity: 1 });
  check({ deliveryMode: { pickup: true } });
  check({ deliveryOrderGroups: [{ deliveryMode: { code: 'pe-pickup' } }] });
  assert.throws(() => check({}), /NOT_PERSISTED/);
  assert.throws(() => assertPickupCart(cart, 'TEST'), /CART_REQUIRED/);
  for (const change of [{ pickupItemsQuantity: 0 }, { pickupItemsQuantity: 2 }, { deliveryMode: { pickup: false } },
    { deliveryMode: { code: 'pe-NORMAL1' } }, { deliveryOrderGroups: [{ deliveryMode: { code: 'standard' } }] },
    { deliveryMode: { code: 'unknown' } }]) {
    assert.throws(() => check({ pickupItemsQuantity: 1, ...change }), /CONFLICTING_DELIVERY/);
  }
  for (const change of [{ code: 'other' }, { entries: [{ ...line, quantity: 2 }] }, { entries: [line, line] },
    { entries: [{ ...line, product: { code: 'OTHER' } }] }, { totalPrice: { currencyIso: 'CLP', value: 1 } }]) {
    assert.throws(() => check({ pickupItemsQuantity: 1, ...change }), /SINGLE_PURCHASE_REQUIRED/);
  }
});

test('PE EPP collapsed delivery must show the chosen location together with the pickup label', () => {
  const location = 'Miraflores Av. Santa Cruz 827';
  assert.ok(matchesCollapsed('Punto de recojo\n' + location));
  for (const text of [location, 'RECOJO EN TIENDA', 'Envío regular ' + location, 'Punto de recojo Miraflores Santa Cruz 828']) {
    assert.ok(!matchesCollapsed(text));
  }
});
