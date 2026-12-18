const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { getEppConfig } = require('../../config/markets/epp');
const { assertReceiptRun, isReceipt } = require('../../utils/dstEppReceipt.cjs');
const { assertPickupMode } = require('../../utils/dstEppPickup.cjs');

test('CL Alianzas pickup requires the dedicated order, S2 and both grants, with no replay', () => {
  const id = 'SAM-24861';
  const flags = { ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' };
  const { env } = plan(['sam', id, '--env=S2'], flags);
  const cfg = getEppConfig('CL', env);
  const info = { title: id + ' @dst' };
  assertReceiptRun(info, cfg, id, env);
  for (const invalid of [{ ALLOW_PAYMENT_SUBMIT: '0' }, { ALLOW_ORDER_SUBMIT: '0' },
    { DST_DIRECT_ORDER_ID: 'SAM-24859' }, { EPP_RESUME_PENDING_ORDER: '1' }, { EPP_RUN_ID: '' }]) {
    assert.throws(() => assertReceiptRun(info, cfg, id, { ...env, ...invalid }), /DIRECT_S2/);
  }
  assert.throws(() => assertReceiptRun({ ...info, retry: 1 }, cfg, id, env), /DIRECT_S2/);
  assert.throws(() => assertReceiptRun(info, { ...cfg, market: 'CO' }, id, env), /DIRECT_S2/);
  assert.equal(isReceipt({ id, market: 'CL', store: 'EPP', kind: 'home-delivery' }), false);
});

test('CL Alianzas verifies pickup before financial submission and rejects conflicting delivery data', () => {
  const cart = { deliveryMode: { code: 'cl-pickup' }, pickupItemsQuantity: 1 };
  assertPickupMode(cart, 'CL');
  assertPickupMode({ deliveryOrderGroups: [{ deliveryMode: { pickup: true } }] }, 'CL');
  assertPickupMode({ pickupStore: { name: 'Samsung Arauco Maipú' } }, 'CL');
  for (const invalid of [{}, { pickupStore: {} }, { pickupItemsQuantity: 0 },
    { deliveryMode: { code: 'standard' }, pickupItemsQuantity: 1 },
    { ...cart, deliveryOrderGroups: [{ deliveryMode: { code: 'home-delivery' } }] },
    { ...cart, deliveryMode: { pickup: false, code: 'cl-pickup' } }]) {
    assert.throws(() => assertPickupMode(invalid, 'CL'), /CL_EPP_PICKUP/);
  }
  assert.throws(() => assertPickupMode(cart, 'MX'), /MARKET_REQUIRED/);
});
