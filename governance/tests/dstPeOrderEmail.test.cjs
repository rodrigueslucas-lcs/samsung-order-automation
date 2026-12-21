const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const business = require('../../reporting/evidence/evidenceContext');
const Reporter = require('../../reporting/evidence/SmbEvidenceReporter');
const { priorOrder } = require('../../utils/dstReceiptSource.cjs');

const source = fs.readFileSync(require.resolve('../../flows/pe/homeDeliveryOrder.js'), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/export async function/g, 'async function');
const id = 'SAM-25100';
const order = 'PE000000-00000001';
const run = '1000000000000-1';

// Use the real evidence writer and reader while isolating all checkout and journal calls.
async function failedVerification(caseId) {
  const config = { environment:'S2', baseUrl:new URL('https://stg2.shop.samsung.com/pe/'), sku:'TEST' };
  const page = { url:() => config.baseUrl.href + 'confirmation' };
  const info = { annotations:[] };
  const noop = () => {};
  const unexpected = () => assert.fail('Failed verification must leave the hold and journal intact');
  const submit = vm.runInNewContext(source + '\nsubmitGuestOrder', {
    URL, business, testData:{}, pickup:{ id:'SAM-25091' },
    test:{ step:(_title, callback) => callback() },
    expect:value => ({
      toHaveURL:noop, toBe:expected => assert.equal(value, expected),
      toMatch:pattern => assert.match(value, pattern),
    }),
    guards:{ requireOptIn:noop },
    attempts:{ assertAvailable:noop, begin:() => ({ observe:noop, confirm:unexpected }) },
    OrderConfirmationPage:class { validateOrderCreated() { return order; } },
    evidence:{ attachOrderEvidence:noop },
  });
  const payment = {
    selectCreditCard:noop, fillCardData:noop, validateCreditCardReady:noop,
    placeOrderAndCapture:() => ({ orderCode:order }),
  };
  const tracking = { arm:noop, verify:async () => { throw Error('verification timeout'); } };
  await assert.rejects(submit(page, config, info, caseId, { begin:noop, confirmed:unexpected },
    payment, tracking), /verification timeout/);
  const reporter = new Reporter();
  reporter.onTestEnd({ title:caseId, titlePath:() => [caseId], location:{ file:__filename } },
    { status:'failed', annotations:info.annotations });
  return reporter.tests;
}

test('PE email timeout retains the confirmed order for read-only reconciliation without claiming delivery', async () => {
  const rows = await failedVerification(id);
  assert.equal(priorOrder(id, run, rows), order);
  assert.equal(rows[0].confirmationValidated, true);
  assert.equal(rows[0].orderInMessage, undefined);
  assert.equal(rows[0].result, 'failed');
  assert.throws(() => priorOrder(id, run, [{ ...rows[0], environment:'S1' }]));
});

test('A failed PE tracking check cannot become a confirmation email receipt', async () => {
  const rows = await failedVerification('SAM-25102');
  assert.throws(() => priorOrder(id, run, rows));
});
