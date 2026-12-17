const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');

test('reading a tracking OTP never captures the email as screenshot evidence', async () => {
  const source = fs.readFileSync(path.join(root, 'pages/MailinatorPage.js'), 'utf8')
    .replace(/^import .*;\r?\n/gm, '')
    .replace('export default class MailinatorPage', 'class MailinatorPage');
  const sandbox = { BasePage: class {}, process: { env: {} }, Date, Set };
  vm.runInNewContext(`${source}\nthis.MailinatorPage = MailinatorPage;`, sandbox);
  const reader = Object.create(sandbox.MailinatorPage.prototype);
  reader.page = { getByText: () => ({ waitFor: async () => {} }) };
  reader.snapshotInbox = async () => [];
  reader.inboxRows = async () => ({ count: async () => 1,
    nth: () => ({ evaluate: async () => 'new-message', click: async () => {} }) });
  reader.readOpenMessage = async () => ({ sender: 'Customer Services Team',
    subject: 'Samsung Código de Verificación', bodyText: 'fixture' });
  reader.extractOtp = () => 'synthetic-fixture';
  reader.screenshot = async () => { throw new Error('OTP email must not be captured'); };
  const result = await reader.waitForOtpEmail({ timeoutMs: 1000 });
  assert.equal(result.otp, 'synthetic-fixture');
});

test('tracking closes its email tab before submitting OTP and captures the known storefront error', () => {
  const source = fs.readFileSync(path.join(root, 'tests/markets/mx/qst/base-store/tracking-safe.spec.js'), 'utf8');
  const read = source.indexOf('otpEmail = await mailinator.waitForOtpEmail');
  const close = source.indexOf('await mailPage.close()', read);
  const submit = source.indexOf('await trackingPage.submitVerificationCode', read);
  assert.ok(read > 0 && close > read && submit > close);
  assert.match(source.slice(read, submit), /finally\s*\{[\s\S]*await mailPage\.close\(\);[\s\S]*await page\.bringToFront\(\)/);
  assert.match(source, /body: await notFoundMessage\.screenshot\(/);
  assert.match(source, /body: await page\.screenshot\(/);
});

test('MX S2 tracking protects the submit until the exact confirmation and receipt have been saved', () => {
  const source = fs.readFileSync(path.join(root, 'tests/markets/mx/qst/base-store/tracking-safe.spec.js'), 'utf8');
  const body = source.slice(source.indexOf('async function createFreshGuestOrder'), source.indexOf('  const { checkout } = await reachMxGuestPayment'));
  let previous = -1;
  for (const step of ['requirePaymentSubmitOptIn()', 'requireOptIn("ALLOW_ORDER_SUBMIT"', 'submissionHold("MX", "S2", "SAM-25010")',
    'hold.assertClear()', 'await reachMxGuestStandardPayment(', 'await payment.validateCreditCardReady(', 'hold.begin()',
    'await payment.placeOrderAndCapture()', 'await payment.validateMxOrderConfirmation(result.orderCode)',
    'fs.writeFileSync(guestOrderRuntimeFile', 'hold.confirmed(result.orderCode)']) {
    const at = body.indexOf(step);
    assert.ok(at > previous, step);
    previous = at;
  }
  assert.equal(body.split('hold.confirmed(').length, 2);
});

test('negative or contradictory receipts cannot authorize reuse for guest tracking', () => {
  const {getMxTrackingPrerequisite} = require('../../utils/mxTrackingPrerequisite.cjs');
  const order = {market:'MX',environment:'S2',orderNumber:'MX261009-12345678',inbox:'qa',email:'qa@mailinator.com'};
  for(const status of ['unconfirmed','awaiting confirmation','confirmation failed']) {
    assert.equal(getMxTrackingPrerequisite({...order,status},'S2'),null);
  }
  assert.equal(getMxTrackingPrerequisite({...order,confirmed:false,status:'confirmed'},'S2'),null);
  assert.equal(getMxTrackingPrerequisite({...order,status:'confirmed'},'S2').orderNumber,order.orderNumber);
});
