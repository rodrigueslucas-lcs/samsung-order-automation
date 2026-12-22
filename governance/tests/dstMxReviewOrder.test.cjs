const test = require('node:test');
const assert = require('node:assert/strict');
const { plan } = require('../../utils/samRunner.cjs');
const fs = require('node:fs');
const vm = require('node:vm');

for (const id of ['SAM-25009', 'SAM-24997', 'SAM-24998', 'SAM-25007', 'SAM-25008', 'SAM-25003']) test('MX ' + id + ' is a single direct S2 payment with both opt-ins', () => {
  const env = { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1', DST_DIRECT_ORDER_ID: id,
    ...(id === 'SAM-25008' ? { VALIDATE_ORDER_EMAIL: '1' } : {}) };
  const direct = ['sam', id, '--env=S2', '--headless'];
  const run = plan(direct, env);
  assert.equal(run.env.DST_DIRECT_ORDER_ID, id);
  assert.equal(run.env.ALLOW_PAYMENT_SUBMIT, '1');
  assert.equal(run.env.ALLOW_ORDER_SUBMIT, '1');
  assert.ok(run.command.includes('--retries=0'));
  for (const blocked of [
    plan(['sam', id], env), plan(['sam', id, '--env=S1'], env), plan([...direct, '--list'], env),
    plan(direct, { ...env, ALLOW_ORDER_SUBMIT: '0' }), plan(direct, { ...env, ALLOW_PAYMENT_SUBMIT: '0' }),
    plan(['dst', '--market=mx', '--env=S2'], env),
    ...(id === 'SAM-25008' ? [plan(direct, { ...env, VALIDATE_ORDER_EMAIL: '0' })] : []),
  ]) {
    assert.equal(blocked.env.ALLOW_ORDER_SUBMIT, '0');
    assert.equal(blocked.env.ALLOW_PAYMENT_SUBMIT, '0');
    assert.equal(blocked.env.DST_DIRECT_ORDER_ID, '');
  }
});

test('MX receipt uses a new verified inbox and retains the hold on any failure before correlation', () => {
  const flow = fs.readFileSync('flows/mx/dstReviewOrder.js', 'utf8');
  const spec = fs.readFileSync('tests/markets/mx/dst/base-store/email.spec.js', 'utf8');
  assert.doesNotMatch(spec, /test\.(?:skip|fixme)|MX_ORDER_CODE|MAILINATOR_INBOX/);
  assert.match(spec, /retries: 0/);
  assert.match(flow, /env\.VALIDATE_ORDER_EMAIL !== '1'/);
  const steps = ['hold.assertClear()', "prepareReceiptInbox(page, 'MX')", 'reachMxEmailPayment(page, config, box.email)',
    'hold.begin()', 'payment.placeOrderAndCapture()', 'payment.validateMxOrderConfirmation(orderCode)',
    'box.verify(publicCode, info)', 'confirmationEmailMatched:true', 'hold.confirmed(orderCode)'];
  let previous = -1;
  for (const step of steps) {
    const index = flow.indexOf(step);
    assert.ok(index > previous, step);
    previous = index;
  }
  assert.equal(flow.match(/payment\.placeOrderAndCapture\(/g).length, 1);
});

test('MX receipt rejects missing permissions, inherited targets and retries before any browser opens', async () => {
  const env = { DST_DIRECT_ORDER_ID:'SAM-25008', DST_ENVIRONMENT:'S2', TEST_MARKET:'MX',
    TEST_STORE:'BASE_STORE', TEST_SUITE:'DST', DST_PRIORITY:'P2', ALLOW_ORDER_SUBMIT:'1',
    ALLOW_PAYMENT_SUBMIT:'1', VALIDATE_ORDER_EMAIL:'1' };
  const source = fs.readFileSync('flows/mx/dstReviewOrder.js','utf8')
    .replace(/^import .+;\r?\n/gm,'').replace(/^export /gm,'');
  const info = { title:'SAM-25008 @dst', retry:0, repeatEachIndex:0 };
  const run = (overrides, metadata = {}) => vm.runInNewContext(source + '\nplaceMxEmailOrder;', {
    process:{ env:{ ...env, ...overrides } },
    mx:{ getMxConfig: () => assert.fail('blocked cases must stop before configuration') },
  })(null, { ...info, ...metadata });
  for (const key of ['ALLOW_PAYMENT_SUBMIT','ALLOW_ORDER_SUBMIT','VALIDATE_ORDER_EMAIL','DST_DIRECT_ORDER_ID']) {
    await assert.rejects(run({ [key]:undefined }), /MX_EMAIL_DIRECT_S2_REQUIRED/);
  }
  for (const metadata of [{retry:1},{repeatEachIndex:1},{title:'SAM-25007 @dst'}]) {
    await assert.rejects(run({},metadata), /MX_EMAIL_DIRECT_S2_REQUIRED/);
  }
  await assert.rejects(run({DST_ENVIRONMENT:'S1'}), /MX_EMAIL_DIRECT_S2_REQUIRED/);
  await assert.rejects(run({DST_DIRECT_ORDER_ID:'SAM-25007'}), /MX_EMAIL_DIRECT_S2_REQUIRED/);
});
