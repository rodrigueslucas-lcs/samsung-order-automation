const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { assertReceiptRun, isReceipt } = require('../../utils/dstEppReceipt.cjs');

for (const [id, market, program] of [
  ['SAM-25041', 'MX', 'pymesmx'],
  ['SAM-25134', 'PE', 'pe_membership_vip'],
]) {
  test(id + ' pickup requires a single S2 programme run and both grants', () => {
    const args = ['sam', id, '--env=S2', '--headless'];
    const grants = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1' };
    const { cases, env } = plan(args, grants);
    assert.equal(cases.length, 1);
    assert.equal(cases[0].market, market);
    assert.equal(cases[0].kind, 'store-pickup');
    assert.ok(isReceipt(cases[0]));
    assert.equal(isReceipt({ ...cases[0], kind: 'home-delivery' }), false);
    assert.equal(isReceipt({ ...cases[0], store: 'BASE_STORE' }), false);
    assert.equal(env.DST_DIRECT_ORDER_ID, id);
    const rootUrl = new URL('https://stg2.shop.samsung.com/' + market.toLowerCase() + '/multistore/' + program + '/' + program + '/');
    const config = { market, program, environment: 'S2', authSlot: 'primary', rootUrl, cartUrl: new URL('cart', rootUrl) };
    const info = { title: id + ' Store pickup', retry: 0, repeatEachIndex: 0 };
    assertReceiptRun(info, config, id, env);
    for (const delta of [{ retry: 1 }, { repeatEachIndex: 1 }, { title: 'Different scenario' }]) {
      assert.throws(() => assertReceiptRun({ ...info, ...delta }, config, id, env), /DIRECT_S2/);
    }
    for (const delta of [{ authSlot: 'second' }, { program: 'other' }, { environment: 'S1' }]) {
      assert.throws(() => assertReceiptRun(info, { ...config, ...delta }, id, env), /DIRECT_S2/);
    }
    for (const denied of [
      plan([...args, '--list'], grants),
      plan(args, { ALLOW_ORDER_SUBMIT: '1' }),
      plan(args, { ALLOW_PAYMENT_SUBMIT: '1' }),
    ]) {
      assert.equal(denied.env.ALLOW_ORDER_SUBMIT, '0');
      assert.equal(denied.env.ALLOW_PAYMENT_SUBMIT, '0');
      assert.equal(denied.env.EPP_RUN_ID, undefined);
    }
  });
}
