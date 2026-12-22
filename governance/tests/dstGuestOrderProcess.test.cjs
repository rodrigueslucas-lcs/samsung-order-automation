const test = require('node:test');
const assert = require('node:assert/strict');
const { requireRun, receiptCheck } = require('../../utils/dstGuestOrderProcess.cjs');
const { plan } = require('../../utils/samRunner.cjs');

for (const [market, id] of [['CO','SAM-24921'], ['MX','SAM-25012']]) {
  test(market + ' order process requires a single direct S2 run with BO and both grants', () => {
    const args = ['sam', id, '--env=S2', '--headless'];
    const flags = { ALLOW_ORDER_SUBMIT:'1', ALLOW_PAYMENT_SUBMIT:'1' };
    const info = { title:id + ' @dst', retry:0, repeatEachIndex:0 };
    const run = plan(args, flags);
    assert.equal(requireRun(market, info, run.env), id);
    assert.ok(run.command.includes('--retries=0'));
    for (const invalid of [plan([...args, '--list'], flags), plan(['sam', id, '--env=S1'], flags),
      plan(args, { ...flags, ALLOW_PAYMENT_SUBMIT:'0' }), plan(args, { ...flags, ALLOW_ORDER_SUBMIT:'0' }),
      plan(['dst', '--market=' + market.toLowerCase(), '--env=S2'], flags)]) {
      assert.equal(invalid.env.ALLOW_ORDER_SUBMIT, '0');
      assert.equal(invalid.env.ALLOW_PAYMENT_SUBMIT, '0');
      assert.throws(() => requireRun(market, info, invalid.env));
    }
    for (const extra of [{ retry:1 }, { repeatEachIndex:1 }, { title:id + '0 @dst' }])
      assert.throws(() => requireRun(market, { ...info, ...extra }, run.env));
    for (const extra of [{ BACKOFFICE_ENV:'s1' }, { BACKOFFICE_URL:'https://example.org/' }, { TEST_STORE:'EPP' }])
      assert.throws(() => requireRun(market, info, { ...run.env, ...extra }));
  });
  test(market + ' correlates the confirmed order once within the BO window', async () => {
    const code = market + '261218-12345678';
    const start = Date.now();
    const check = receiptCheck(market, async window => {
      assert.equal(window.orderCode, code);
      assert.ok(window.from >= start + 300000);
      assert.equal(window.until, start + 600000);
      return 'SHIPPING_REQUESTED';
    }, start);
    assert.throws(() => check.result());
    for (const [order, time] of [['XX261218-12345678', start], [code, start - 1], [code, start + 600000]]) {
      await assert.rejects(receiptCheck(market, () => assert.fail('invalid receipt'), start).confirmed(order, time),
        /REQUIRED_NO_RETRY/);
    }
    await check.confirmed(code, start);
    assert.deepEqual(check.result(), { orderCode:code, finalStatus:'SHIPPING_REQUESTED' });
    await assert.rejects(check.confirmed(code, start), /REQUIRED_NO_RETRY/);
    const pending = receiptCheck(market, async () => 'TEMPORARY', start);
    await assert.rejects(pending.confirmed(code, start), /NOT_OBSERVED/);
    assert.throws(() => pending.result());
  });
}

const { mxJobRunner } = require('../../utils/dstGuestOrderProcess.cjs');
const { verifyShipping } = require('../../utils/boShippingWindow.cjs');
const args = ['sam', 'SAM-25012', '--env=S2', '--new-order'];
const mxInfo = { title: 'SAM-25012 @dst', retry: 0, repeatEachIndex: 0 };
const grant = { ALLOW_CRONJOB_RUN: '1' };

test('MX batches require an explicit local direct S2 grant and cannot run during discovery', () => {
  const env = plan(args, grant).env;
  assert.equal(typeof mxJobRunner('MX', mxInfo, assert.fail, env), 'function');
  for (const denied of [plan(args, {}).env, plan([...args, '--list'], grant).env,
    plan(args, { ...grant, CI:'1' }).env, { ...env, LOCAL_SAM_ORDER_RUN:'' }]) {
    assert.equal(mxJobRunner('MX', mxInfo, assert.fail, denied), undefined);
  }
  assert.equal(mxJobRunner('CO', mxInfo, assert.fail, env), undefined);
  assert.throws(() => mxJobRunner('MX', { ...mxInfo, retry:1 }, assert.fail, env));
});

test('Only the pending MX stage is run, at most once, followed by an exact order read', async () => {
  const financial = 'mx-tokoFinancialInitialUpdateJob';
  const warehouse = 'mx-tokoTransferConsignmentToWarehouseJob';
  for (const [pending, expected] of [
    [[], []], [['ORDER_SPLIT'], [warehouse]],
    [['Waiting for Send Financial', 'Order Split', 'Order Split'], [financial, warehouse]],
    [['Payment Captured'], []],
  ]) {
    const calls = [];
    const orderCode = 'MX261222-12345678';
    const run = mxJobRunner('MX', mxInfo, async (_, code, job) => {
      assert.equal(code, orderCode);
      calls.push(job);
    }, plan(args, grant).env);
    let time = 0;
    const seen = [];
    const result = await verifyShipping({ orderCode, from:300000, until:600000 },
      async code => {
        assert.equal(code, orderCode);
        return pending.shift() ?? 'Shipping Requested';
      }, event => seen.push(event), {
        advance:(code, status) => run({}, code, status), now:() => time, wait:async ms => { time += ms; },
      });
    assert.equal(seen[0].at, 0);
    assert.equal(result, 'Shipping Requested');
    assert.deepEqual(calls, expected);
  }
});

test('Ambiguous batch action is never repeated', async () => {
  const run = mxJobRunner('MX', mxInfo, async () => { throw Error('uncertain'); }, plan(args, grant).env);
  await assert.rejects(run({}, 'CO261222-12345678', 'order split'), /INVALID_MX_ORDER/);
  await assert.rejects(run({}, 'MX261222-12345678', 'order split'), /uncertain/);
  assert.equal(await run({}, 'MX261222-12345678', 'order split'), false);
});
