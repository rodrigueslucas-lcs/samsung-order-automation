const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const { executionPlan } = require('../../utils/dstExecution.cjs');

for (const [market, id] of [['MX', 'SAM-24980'], ['CO', 'SAM-24891'], ['CO', 'SAM-24894']]) {
  test(id + ' allows only an explicit S2 trade-in without payment or recording', () => {
    const inherited = { DST_DIRECT_TRADE_ID: id, ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1',
      ALLOW_REWARDS_REDEEM: '1', PW_TRACE: '1', PW_VIDEO: '1' };
    const args = ['sam', id, '--env=S2', '--headed'];
    const { env } = plan(args, inherited);
    assert.equal(env.DST_DIRECT_TRADE_ID, id);
    assert.equal(env.TEST_MARKET, market);
    assert.equal(env.DST_DIRECT_ORDER_ID, '');
    assert.equal(env.PLAYWRIGHT_NO_COPY_PROMPT, '1');
    for (const key of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT', 'ALLOW_REWARDS_REDEEM', 'PW_TRACE', 'PW_VIDEO']) {
      assert.equal(env[key], '0', key);
    }
    assert.equal(plan([...args, '--list'], inherited).env.DST_DIRECT_TRADE_ID, '');
    assert.equal(plan(['sam', id, '--headed'], inherited).env.DST_DIRECT_TRADE_ID, '');
    const group = executionPlan([market, '--store', 'BASE_STORE', '--priority', 'P2', '--ids', id],
      { ...inherited, DST_ENVIRONMENT: 'S2' });
    assert.equal(group.childEnv.DST_DIRECT_TRADE_ID, '');
  });
}
