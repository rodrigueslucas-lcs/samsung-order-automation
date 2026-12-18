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
