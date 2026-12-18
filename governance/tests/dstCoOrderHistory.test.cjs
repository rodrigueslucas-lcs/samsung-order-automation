const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { getCoQstConfig } = require('../../config/markets/co');
const { requireCoOrderHistory, coHistoryProof } = require('../../flows/co/dstOrderHistory.cjs');

test('CO history proves the new order and an unrelated purchase visible before checkout', () => {
  const first = 'CO261218-11111111', second = 'CO261218-22222222_3';
  assert.equal(coHistoryProof([first], second, [second, first]), true);
  assert.equal(coHistoryProof([first], second, [second]), false);
  assert.equal(coHistoryProof([first], second, [first, second + '0']), false);
  assert.equal(coHistoryProof([first, second], second, [first, second]), false);
  assert.equal(coHistoryProof([first, second.split('_')[0]], second, [first, second]), false);
  assert.equal(coHistoryProof(['PE261218-11111111'], second, ['PE261218-11111111', second]), false);
});

test('CO history authorizes only a direct single S2 Base Store run with both flags and FIRST', () => {
  const id = 'SAM-24877';
  const flags = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1' };
  const direct = ['sam', id, '--env=S2'];
  const run = plan(direct, flags);
  assert.ok(run.command.includes('--retries=0'));
  const cfg = getCoQstConfig({});
  const info = { title: id + ' @dst', retry: 0, repeatEachIndex: 0 };
  requireCoOrderHistory(cfg, info, run.env);
  for (const r of [plan(['sam', id], flags), plan([...direct, '--list'], flags), plan(['dst', '--market=co', '--env=S2'], flags),
    plan(['sam', id, '--env=S1'], flags), plan(direct, { ...flags, ALLOW_ORDER_SUBMIT: '0' }),
    plan(direct, { ...flags, ALLOW_PAYMENT_SUBMIT: '0' })]) {
    assert.equal(r.env.ALLOW_ORDER_SUBMIT, '0');
    assert.throws(() => requireCoOrderHistory(cfg, info, r.env), /DIRECT_S2_REQUIRED/);
  }
  for (const change of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'SAM-24912 @qst' }]) {
    assert.throws(() => requireCoOrderHistory(cfg, { ...info, ...change }, run.env), /DIRECT_S2_REQUIRED/);
  }
  for (const change of [{ CO_AUTH_SLOT: 'second' }, { TEST_STORE: 'EPP' }, { TEST_SUITE: 'QST' }]) {
    assert.throws(() => requireCoOrderHistory(cfg, info, { ...run.env, ...change }), /DIRECT_S2_REQUIRED/);
  }
  assert.throws(() => requireCoOrderHistory({ ...cfg, baseUrl: new URL('https://shop.samsung.com/co/') }, info, run.env), /DIRECT_S2_REQUIRED/);
});
