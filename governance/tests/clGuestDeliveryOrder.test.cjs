const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const clConfig = require('../../config/markets/cl.js');
const guards = require('../../utils/destructiveGuards');
const source = fs.readFileSync('flows/cl/clGuestDeliveryOrder.js','utf8')
  .replace(/^import .*;\r?\n/gm, '').replaceAll('export async function', 'async function');
const config = { CL_QST_ENVIRONMENT:'S2', ALLOW_PAYMENT_SUBMIT:'1', ALLOW_ORDER_SUBMIT:'1' };

function orderCapture({ errors = [], url = 'https://stg2.shop.samsung.com/cl/orderConfirmation', visible = true }) {
  const calls = [];
  const page = {};
  const locator = {
    screenshot:async options => {
      calls.push('capture');
      assert.equal(options.animations, 'disabled');
      const error = errors.shift();
      if (error) throw error;
      return Buffer.from('same-order');
    },
  };
  const expect = target => ({
    async toHaveURL(matches) {
      calls.push('route');
      assert.equal(target, page);
      if (!matches(new URL(url))) throw Error('not on CL confirmation');
    },
    async toBeVisible() {
      calls.push('same-order');
      assert.equal(target, locator);
      if (!visible) throw Error('order no longer visible');
    },
  });
  const capture = vm.runInNewContext(source + '\ncaptureClOrderNumber;', { expect });
  return { calls, run:() => capture(page, locator) };
}

test('CL order capture retries only the detached order link, after checking CL and the same locator', async () => {
  const stable = orderCapture({});
  assert.equal((await stable.run()).toString(), 'same-order');
  assert.deepEqual(stable.calls, ['capture']);
  const replaced = orderCapture({ errors:[Error('locator.screenshot: Element is not attached to the DOM')] });
  assert.equal((await replaced.run()).toString(), 'same-order');
  assert.deepEqual(replaced.calls, ['capture','route','same-order','capture']);
});

test('CL capture fails closed on navigation, missing order, repeated detach or unrelated screenshot errors', async () => {
  const detached = Error('locator.screenshot: Element is not attached to the DOM');
  for (const url of ['https://stg2.shop.samsung.com/cl/checkout/one','https://stg2.shop.samsung.com/pe/orderConfirmation']) {
    const moved = orderCapture({ url, errors:[detached] });
    await assert.rejects(moved.run(), /not on CL confirmation/);
    assert.deepEqual(moved.calls, ['capture','route']);
  }
  const missing = orderCapture({ errors:[detached], visible:false });
  await assert.rejects(missing.run(), /no longer visible/);
  assert.deepEqual(missing.calls, ['capture','route','same-order']);
  const repeated = orderCapture({ errors:[detached, detached] });
  await assert.rejects(repeated.run(), /not attached/);
  assert.deepEqual(repeated.calls, ['capture','route','same-order','capture']);
  const timeout = orderCapture({ errors:[Error('locator.screenshot: Timeout')] });
  await assert.rejects(timeout.run(), /Timeout/);
  assert.deepEqual(timeout.calls, ['capture']);
});

function run(overrides = {}, info = {}, id = 'SAM-24817', callback, verifyProcessing) {
  const env = { ...config, ...overrides };
  const hold = {
    submissionHold(market, environment, scope) {
      assert.equal(market, 'CL');
      assert.equal(environment, 'S2');
      assert.equal(scope, id);
      return { assertClear: () => { throw Error('pending hold ' + id); } };
    },
  };
  const flow = vm.runInNewContext(source + '\nguestCheckout;', {
    process:{ env }, clConfig:{getClQstConfig:() => clConfig.getClQstConfig(env)}, submission:hold,
    guards:{requirePaymentSubmitOptIn:()=>guards.requirePaymentSubmitOptIn(env),
      requireOptIn:(key, action)=>guards.requireOptIn(key, action, env)},
  });
  return flow({}, info, id, callback, verifyProcessing);
}

test('SAM-24831 requires a BO verifier, CL S2 QST and a fresh guest hold before checkout', async () => {
  const id = 'SAM-24831';
  const cfg = { BACKOFFICE_ENV:'s2', TEST_MARKET:'CL', TEST_SUITE:'P1/QST', TEST_STORE:'BASE_STORE' };
  const info = { title:id + ' @qst' };
  const execute = (changes, testInfo = info, verify = assert.fail) =>
    run({ ...cfg, ...changes }, testInfo, id, undefined, verify);
  for (const change of [{ BACKOFFICE_ENV:'s1' }, { TEST_MARKET:'MX' }, { TEST_STORE:'EPP' },
      { TEST_SUITE:'DST' }, { CL_QST_ENVIRONMENT:'S1' }]) await assert.rejects(execute(change), /BLOCKED/);
  await assert.rejects(execute({}, info, null), /BLOCKED/);
  await assert.rejects(execute({}, { ...info, retry:1 }), /BLOCKED/);
  await assert.rejects(execute({}, { ...info, repeatEachIndex:1 }), /BLOCKED/);
  await assert.rejects(execute({}, { title:'SAM-24817 @qst' }), /BLOCKED/);
  await assert.rejects(execute({ ALLOW_ORDER_SUBMIT:'0' }), /ALLOW_ORDER_SUBMIT/);
  await assert.rejects(execute({ ALLOW_PAYMENT_SUBMIT:'0' }), /ALLOW_PAYMENT_SUBMIT/);
  await assert.rejects(execute({}), /pending hold SAM-24831/);
});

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

test('CL receipt requires a direct P2 guest order and an isolated permission and hold', async () => {
  const id = 'SAM-24827';
  const info = { title:id + ' @dst @guest' };
  const grants = { DST_DIRECT_ORDER_ID:id, DST_ENVIRONMENT:'S2', VALIDATE_ORDER_EMAIL:'1',
    TEST_SUITE:'DST', TEST_MARKET:'CL', TEST_STORE:'BASE_STORE', DST_PRIORITY:'P2' };
  for (const key of Object.keys(grants)) {
    await assert.rejects(run({ ...grants, [key]:'' }, info, id), /BLOCKED/);
  }
  for (const direct of ['SAM-24828','SAM-24829']) {
    await assert.rejects(run({ ...grants, DST_DIRECT_ORDER_ID:direct }, info, id), /BLOCKED/);
    await assert.rejects(run(grants, { title:direct + ' @dst' }, id), /BLOCKED/);
  }
  await assert.rejects(run({ ...grants, CL_QST_ENVIRONMENT:'S1' }, info, id), /BLOCKED/);
  await assert.rejects(run(grants, { ...info, retry:1 }, id), /BLOCKED/);
  await assert.rejects(run(grants, { ...info, repeatEachIndex:1 }, id), /BLOCKED/);
  await assert.rejects(run(grants, info, id, () => {}), /BLOCKED/);
  for (const flag of ['ALLOW_PAYMENT_SUBMIT','ALLOW_ORDER_SUBMIT']) {
    await assert.rejects(run({ ...grants, [flag]:'0' }, info, id), new RegExp(flag));
  }
  await assert.rejects(run(grants, info, id), /pending hold SAM-24827/);
});

test('CL receipt accepts only a verified CL inbox, correlates the public code and emits no message data', async () => {
  const events = [];
  const page = { bringToFront:async () => events.push('ready') };
  const box = {};
  const { prepareClReceipt, verifyClReceipt } = vm.runInNewContext(source + '\n({prepareClReceipt,verifyClReceipt});', {
    prepareReceiptInbox:async (target, market) => {
      assert.equal(target, page);
      assert.equal(market, 'CL');
      return box;
    },
    evidence:{ recordBusinessEvidence:(_, data) => events.push(data) },
  });
  await assert.rejects(prepareClReceipt(page), /BLOCKED/);
  const publicCode = 'CL000000-00000001';
  const proof = { senderMatched:true, confirmationSubject:true, orderInMessage:true, body:'private' };
  box.verify = async order => {
    assert.equal(order, publicCode);
    return proof;
  };
  box.email = 'mx-' + 'a'.repeat(20) + '@mailinator.com';
  await assert.rejects(prepareClReceipt(page), /BLOCKED/);
  box.email = box.email.replace('mx-', 'cl-');
  assert.equal(await prepareClReceipt(page), box);
  await assert.rejects(verifyClReceipt(box, 'PE000000-00000001', {}), /confirmed CL/);
  for (const key of ['senderMatched','confirmationSubject','orderInMessage']) {
    proof[key] = false;
    await assert.rejects(verifyClReceipt(box, publicCode, {}), /Do not submit again/);
    proof[key] = true;
  }
  assert.deepEqual(events, ['ready']);
  await verifyClReceipt(box, publicCode + '_1', {});
  assert.deepEqual({ ...events[1] }, { orderCode:publicCode, orderEmailConfirmed:true,
    senderMatched:true, confirmationSubject:true, orderInMessage:true });
  assert.match(source, /\(\) => prepareClReceipt\(page\)[^]*?await prepare\(page, config/);
  assert.match(source, /if \(receipt\) await test\.step[^]*?verifyClReceipt\(box, created\.orderCode, info\)\);\s+hold\.confirmed\(created\.orderCode\)/);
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
