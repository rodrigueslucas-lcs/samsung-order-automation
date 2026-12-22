const { test } = require('node:test');
const assert = require('node:assert/strict');
const { proofOfRedemption, recovery } = require('../../utils/peRewardsResume.cjs');
const snapshot = 'Canje exitoso. Tiene S/ 5,518.50 pendiente de pago. Su nuevo saldo es: 90 puntos. Pagó S/ 10 utilizando puntos Samsung Rewards';
const line = { entryNumber: 0, product: { code: 'SKU' }, quantity: 1, addToCartTime: '2026-12-22T01:00:00Z' };
const old = { type: 'cartWsDTO', user: { uid: 'qa@example.test' }, code: 'cart', entries: [line],
  totalPrice: { value: 5528.5, currencyIso: 'PEN' } };
const split = { splitRemainingAmountInt: 5518.5, redeemPoints: 90 };

test('PE recovery requires original user, line, gross, balance and exact residual', () => {
  const proof = proofOfRedemption(old, snapshot, 'SKU');
  assert.equal(proof.verify(old, split), 5518.5);
  for (const change of [{ user: { uid: 'different@example.test' } }, { code: 'other' },
    { entries: [{ ...line, entryNumber: 3 }] }, { entries: [{ ...line, addToCartTime: '2026-12-21T01:00:00Z' }] },
    { orderCode: 'pending' }, { paymentInfo: {} }, { entries: [] }, { appliedVouchers: [{}] }])
    assert.throws(() => proof.verify({ ...old, ...change }, split));
  for (const change of [{ redeemPoints: 80 }, { splitRemainingAmountInt: 5518.51 }])
    assert.throws(() => proof.verify(old, { ...split, ...change }));
  for (const text of ['', snapshot.replace('10 ', '20 '), snapshot.replace('518', '519')])
    assert.throws(() => proofOfRedemption(old, text, 'SKU'));
  assert.throws(() => recovery({}, '../another', {}), /LOCAL_RUN_REQUIRED/);
});
