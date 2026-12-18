const test = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../../utils/peDstEppReceipt.cjs');
const admission = require('../../utils/dstEppReceipt.cjs');

test('PE EPP review-order requires the dedicated S2 run and both grants without replay', () => {
  const id = 'SAM-25142';
  const info = { title: id + ' @dst @pe' };
  const rootUrl = new URL('https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/');
  const config = { market: 'PE', environment: 'S2', program: 'pe_membership_vip', authSlot: 'primary',
    rootUrl, cartUrl: new URL('cart', rootUrl) };
  const env = { TEST_STORE: 'EPP', TEST_SUITE: 'DST', DST_PRIORITY: 'P2', TEST_MARKET: 'PE',
    DST_ENVIRONMENT: 'S2', ENVIRONMENT: 'S2', DST_DIRECT_ORDER_ID: id, ALLOW_PAYMENT_SUBMIT: '1',
    ALLOW_ORDER_SUBMIT: '1', EPP_RUN_ID: 'ce340e80-fcab-4a5a-886d-bdeec5d433c9' };
  admission.assertReceiptRun(info, config, id, env);
  for (const override of [{ ALLOW_PAYMENT_SUBMIT: '0' }, { ALLOW_ORDER_SUBMIT: '0' },
    { DST_DIRECT_ORDER_ID: 'SAM-25141' }, { EPP_RESUME_PENDING_ORDER: '1' }, { TEST_STORE: 'BASE_STORE' }]) {
    assert.throws(() => admission.assertReceiptRun(info, config, id, { ...env, ...override }), /BLOCKED/);
  }
  assert.throws(() => admission.assertReceiptRun({ ...info, retry: 1 }, config, id, env), /BLOCKED/);
});

test('PE never adopts a previous cart or submits a different cart, quantity, attachment or currency', () => {
  const entry = { product: { code: 'approved' }, quantity: 1 };
  const code = policy.requireEmptyCart({ code: 'own', entries: [], totalItems: 0 });
  const cart = { code, entries: [entry], totalPrice: { value: 1.5, currencyIso: 'PEN' } };
  assert.equal(policy.requirePurchase(cart, 'approved', code), code);
  for (const unknown of [null, {}, cart, { entries: [], totalItems: 1 }, { entries: [], appliedVouchers: ['existing'] }]) {
    assert.throws(() => policy.requireEmptyCart(unknown), /PRESERVED/);
  }
  for (const change of [{ code: 'other' }, { entries: [] }, { entries: [entry, entry] },
    { entries: [{ ...entry, quantity: 2 }] }, { entries: [{ ...entry, selectedAddedServices: [{}] }] },
    { totalPrice: { currencyIso: 'USD', value: 5 } }, { totalPrice: { currencyIso: 'PEN', value: 0 } }]) {
    assert.throws(() => policy.requirePurchase({ ...cart, ...change }, 'approved', code), /SINGLE_PURCHASE/);
  }
  assert.throws(() => policy.requirePurchase(cart, 'other', code), /SINGLE_PURCHASE/);
});

test('PE requires the exact confirmation in this execution before checking its public number', () => {
  const orderCode = 'PE261218-00000001_1';
  const started = Date.now();
  const record = { market: 'PE', environment: 'S2', kind: 'card', status: 'CONFIRMED',
    orderCode, runId: 'run', at: new Date(started).toISOString() };
  const result = { status: 'PASS', stage: 'CONFIRMATION', reason: 'CONFIRMED_CAUSAL_ORDER', orderCode };
  assert.equal(policy.confirmedOrder(result, record, 'run', started), 'PE261218-00000001');
  for (const change of [{ orderCode: 'PE261218-00000001_2' }, { market: 'CO' }, { environment: 'S1' },
    { kind: 'cash' }, { status: 'OBSERVED_ORDER' }, { runId: 'previous' }, { at: new Date(started - 1).toISOString() }]) {
    assert.throws(() => policy.confirmedOrder(result, { ...record, ...change }, 'run', started), /CURRENT_CONFIRMED/);
  }
  assert.throws(() => policy.confirmedOrder({ ...result, status: 'BLOCKED' }, record, 'run', started), /CURRENT_CONFIRMED/);
  assert.match('Revisar pedidos', policy.reviewLabel);
  assert.doesNotMatch('Revisar pedidos anteriores', policy.reviewLabel);
});
