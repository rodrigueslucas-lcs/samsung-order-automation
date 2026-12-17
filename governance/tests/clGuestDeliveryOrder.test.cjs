const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const clConfig = require('../../config/markets/cl.js');
const guards = require('../../utils/destructiveGuards');
const source = fs.readFileSync('flows/cl/clGuestDeliveryOrder.js','utf8')
  .replace(/^import .*;\r?\n/gm, '').replaceAll('export async function', 'async function');
const config = { CL_QST_ENVIRONMENT:'S2', ALLOW_PAYMENT_SUBMIT:'1', ALLOW_ORDER_SUBMIT:'1' };
function run(overrides = {}, info = {}, id = 'SAM-24817', callback) {
  const env = { ...config, ...overrides };
  const hold = {
    submissionHold(market, environment, scope) {
      assert.equal(market, 'CL');
      assert.equal(environment, 'S2');
      assert.equal(scope, id);
      return { assertClear: () => { throw Error('pending hold ' + id); } };
    },
  };
  const flow = vm.runInNewContext(source + '\nrunClGuestOrder;', {
    process:{ env }, clConfig:{getClQstConfig:() => clConfig.getClQstConfig(env)}, submission:hold,
    guards:{requirePaymentSubmitOptIn:()=>guards.requirePaymentSubmitOptIn(env),
      requireOptIn:(key, action)=>guards.requireOptIn(key, action, env)},
  });
  return flow({}, info, id, callback);
}

test('CL home order needs S2, exact storefront, both permissions and the matching durable hold', async () => {
  for (const flag of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT']) {
    await assert.rejects(run({[flag]:'0'}), new RegExp(flag));
  }
  for (const env of [{ CL_QST_ENVIRONMENT:'S1' }, { CL_QST_ENVIRONMENT:'' },
    { CL_STOREFRONT_URL:'https://shop.samsung.com/cl/' },
    { CL_QST_PDP_URL:'https://stg2.shop.samsung.com/cl/p/wrong' }]) {
    await assert.rejects(run(env), /BLOCKED/);
  }
  await assert.rejects(run({}, { retry:1 }), /BLOCKED/);
  await assert.rejects(run({}, { repeatEachIndex:1 }), /BLOCKED/);
  await assert.rejects(run(), /pending hold SAM-24817/);
});

test('CL pickup is S2-only, requires both opt-ins and has its own hold', async () => {
  const pickup = (options, info) => run(options, info, 'SAM-24818');
  await assert.rejects(pickup({CL_QST_ENVIRONMENT:'S1'}), /BLOCKED/);
  await assert.rejects(pickup({ALLOW_ORDER_SUBMIT:'0'}), /ALLOW_ORDER_SUBMIT/);
  await assert.rejects(pickup({ALLOW_PAYMENT_SUBMIT:'0'}), /ALLOW_PAYMENT_SUBMIT/);
  await assert.rejects(pickup({}, {retry:1}), /BLOCKED/);
  await assert.rejects(pickup({}), /pending hold SAM-24818/);
});

test('CL opinion requires a distinct single-run ID and cannot borrow the tracking grant or hold', async () => {
  const id = 'SAM-24828';
  const env = { DST_DIRECT_ORDER_ID:id, DST_ENVIRONMENT:'S2' };
  await assert.rejects(run({}, {}, id), /BLOCKED/);
  await assert.rejects(run({ ...env, DST_DIRECT_ORDER_ID:'SAM-24829' }, {}, id), /BLOCKED/);
  await assert.rejects(run({ ...env, DST_ENVIRONMENT:'S1' }, {}, id), /BLOCKED/);
  await assert.rejects(run(env, { retry:1 }, id), /BLOCKED/);
  await assert.rejects(run(env, {}, id, () => {}), /BLOCKED/);
  for (const flag of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT']) {
    await assert.rejects(run({ ...env, [flag]:'0' }, {}, id), new RegExp(flag));
  }
  await assert.rejects(run(env, {}, id), /pending hold SAM-24828/);
});

test('The CL guest scenarios cannot reuse a permission or bypass tracking', async () => {
  const env = { DST_DIRECT_ORDER_ID:'SAM-24829', DST_ENVIRONMENT:'S2' };
  await assert.rejects(run({}, {}, 'SAM-24829', () => {}), /BLOCKED/);
  await assert.rejects(run(env, {}, 'SAM-24829'), /BLOCKED/);
  await assert.rejects(run(env, {}, 'SAM-24817', () => {}), /BLOCKED/);
  await assert.rejects(run(env, {}, 'SAM-24829', () => {}), /pending hold SAM-24829/);
});

test('CL installments require matching checkout, cash and financed totals even for rounded CLP', () => {
  const { atCashPrice } = require('../../utils/clInstallmentOffer.cjs');
  const cash = '1 cuota de $ 26.480 ($ 26.480)';
  const three = '3 cuotas de $ 8.827 ($ 26.480)';
  const total = '$26.480';
  assert.deepEqual(atCashPrice([cash, three], total), {index:1, count:3, monthly:8827, total:26480});
  assert.equal(atCashPrice([cash, three], '\u200b $26.480').count, 3);
  for (const invalid of [[cash], [three], [cash,'3 cuotas de $ 8.827 ($ 26.481)'],
    [cash,'3 cuotas de $ 9.000 ($ 26.480)'], [cash,'3 cuotas de $ 88.27 ($ 26.480)'],
    [cash,three+' + cargo adicional'], [cash,'3 cuotas de $ 8.827']]) {
    assert.equal(atCashPrice(invalid, total), null);
  }
  assert.equal(atCashPrice([cash,three], '$26.481'), null);
  assert.equal(atCashPrice([cash,three], ''), null);
});

test('CL installments require S2, fresh single attempt, payment and order permission before the dedicated hold', async () => {
  const runOffer = (options, info) => run(options, info, 'SAM-24824');
  await assert.rejects(runOffer({CL_QST_ENVIRONMENT:'S1'}), /BLOCKED/);
  await assert.rejects(runOffer({ALLOW_ORDER_SUBMIT:'0'}), /ALLOW_ORDER_SUBMIT/);
  await assert.rejects(runOffer({ALLOW_PAYMENT_SUBMIT:'0'}), /ALLOW_PAYMENT_SUBMIT/);
  await assert.rejects(runOffer({}, {retry:1}), /BLOCKED/);
  await assert.rejects(runOffer({}), /pending hold SAM-24824/);
});
