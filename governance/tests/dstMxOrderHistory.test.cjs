const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { requireMxOrderHistory, mxHistoryProof, observeHistory } = require('../../utils/dstOrderHistory.cjs');
const id = 'SAM-24966';
const flags = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1' };
test('MX history requires an exact new order and an unrelated order visible before checkout', () => {
  const first = 'MX261218-11111111', second = 'MX261218-22222222_3';
  assert.equal(mxHistoryProof([first], second, [second, first]), true);
  assert.equal(mxHistoryProof([first], second, [second]), false);
  assert.equal(mxHistoryProof([first], second, [first, second + '0']), false);
  assert.equal(mxHistoryProof([second, first], second, [first, second]), false);
  assert.equal(mxHistoryProof([first], first + '_2', [first, first + '_2']), false);
  assert.equal(mxHistoryProof([first, second.split('_')[0]], second, [first, second]), false);
  assert.equal(mxHistoryProof(['PE261218-11111111'], second, ['PE261218-11111111', second]), false);
});
test('MX history submits only once on direct authorized S2 selection', () => {
  const direct = ['sam', id, '--env=S2'];
  const run = plan(direct, flags);
  assert.ok(run.command.includes('--retries=0'));
  const origin = 'https://stg2.shop.samsung.com';
  const cfg = { environment:'S2', sku:'SKU', baseUrl:new URL(origin+'/mx/'), cartUrl:new URL(origin+'/mx/cart'),
    bootstrapUrl:new URL(origin+'/getcookie.html'), pdpUrl:new URL(origin+'/mx/p/SKU') };
  const info = { title: id+' @dst', retry:0, repeatEachIndex:0 };
  requireMxOrderHistory(cfg, info, run.env);
  assert.throws(() => requireMxOrderHistory(cfg, info, { ...run.env, MX_AUTH_SLOT: 'second' }), /DIRECT_S2_REQUIRED/);
  for (const r of [plan(['sam',id],flags), plan([...direct,'--list'],flags), plan(['dst','--market=mx','--env=S2'],flags),
    plan(['sam',id,'--env=S1'],flags), plan(direct,{...flags,ALLOW_ORDER_SUBMIT:'0'}), plan(direct,{...flags,ALLOW_PAYMENT_SUBMIT:'0'})]) {
    assert.equal(r.env.ALLOW_ORDER_SUBMIT, '0');
    assert.throws(() => requireMxOrderHistory(cfg, info, r.env), /DIRECT_S2_REQUIRED/);
  }
  for (const change of [{retry:1},{repeatEachIndex:1},{title:'SAM-25002 @qst'}]) {
    assert.throws(() => requireMxOrderHistory(cfg,{...info,...change},run.env), /DIRECT_S2_REQUIRED/);
  }
  assert.throws(() => requireMxOrderHistory({...cfg,baseUrl:new URL('https://shop.samsung.com/mx/')},info,run.env), /DIRECT_S2_REQUIRED/);
});

test('MX reads the hydrated history before navigating again and requires both codes in one view', async () => {
  const prior = 'MX261218-11111111', current = 'MX261218-22222222';
  let loads = 0, ready = false;
  const orders = {
    openMyOrders: async () => { loads++; ready = false; },
    page: { waitForTimeout: async () => { ready = true; } },
    visibleOrderCodes: async () => ready ? [prior, current] : [],
  };
  const opts = { attempts: 2, samples: 1 };
  const proof = await observeHistory(orders, [prior], current, opts);
  assert.equal(proof.at(-1).proven, true);
  assert.equal(loads, 1);
  orders.visibleOrderCodes = async () => ready ? [current] : [prior];
  const failed = await observeHistory(orders, [prior], current, opts);
  assert.equal(failed.length, 2);
  assert.equal(failed.some(r => r.proven), false);
});
