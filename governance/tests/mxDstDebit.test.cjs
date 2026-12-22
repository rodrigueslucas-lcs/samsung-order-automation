const test = require('node:test');
const assert = require('node:assert/strict');
const { debitQuote, autoApprovedTotal } = require('../../utils/mxDstDebit.cjs');

test('MX requires a debit-only provider quote for this card', () => {
  const url = 'https://api.mercadopago.com/v1/payment_methods/installments?bin=000000';
  const debit = { payment_type_id: 'debit_card' };
  const fixture = '000000-test';
  assert.equal(debitQuote(url, [debit], fixture), true);
  for (const body of [null, [], [{}], [debit, { payment_type_id: 'credit_card' }]]) {
    assert.equal(debitQuote(url, body, fixture), false);
  }
  for (const other of [url.split('?')[0], url.replace('000000','111111'),
    url.replace('.com/', '.com.example/'), url.replace('installments', 'other')]) {
    assert.equal(debitQuote(other, [debit], fixture), false);
  }
});

test('MX only allows the unambiguous Zephyr auto-approval range', () => {
  assert.equal(autoApprovedTotal('Total con IVA\n$650.00'), 650);
  assert.equal(autoApprovedTotal('Total con IVA MXN $700'), 700);
  assert.equal(autoApprovedTotal('Total con IVA\n\u200b $650.00'), 650);
  assert.throws(() => autoApprovedTotal('Total con IVA $6\u200b50'), /FORMAT_UNRECOGNIZED/);
  assert.throws(() => autoApprovedTotal('Total con IVA $700.01'), /AUTO_APPROVAL_TOTAL/);
  for (const invalid of ['Subtotal $600', 'Total $650', 'Subtotal con IVA $650', 'Total con IVA $0', 'Total con IVA $700.01', 'Total con IVA $1,200', 'Total con IVA $650 USD', 'Total con IVA $600 $100']) {
    assert.throws(() => autoApprovedTotal(invalid), /AUTO_APPROVAL_TOTAL|FORMAT_UNRECOGNIZED/);
  }
});

test('MX debit records only a new native error before entering a card and preserves unrelated failures', async () => {
  const { openDebitForm } = require('../../utils/mxDstDebit.cjs');
  const attachments = [];
  const info = { attach: async (name, item) => attachments.push([name, item.contentType]) };
  const pending = () => new Promise(() => {});
  const warning = {
    filter() { return this; }, first() { return this; },
    isVisible: async () => false, waitFor: async () => {}, screenshot: async () => Buffer.from('fixture'),
  };
  const payment = { page: { getByText: () => warning }, selectCreditCard: pending };
  await assert.rejects(openDebitForm(payment, info), /MX_DEBIT_PANEL_REJECTED_BEFORE_CARD_ENTRY/);
  assert.deepEqual(attachments, [['MX debit panel error before card input', 'image/png']]);
  warning.waitFor = pending;
  payment.selectCreditCard = async () => {};
  await openDebitForm(payment, info);
  payment.selectCreditCard = async () => { throw Error('unrelated'); };
  await assert.rejects(openDebitForm(payment, info), /unrelated/);
  payment.page.screenshot = warning.screenshot;
  payment.selectCreditCard = async () => { throw Object.assign(Error('frame absent'), { name: 'TimeoutError' }); };
  await assert.rejects(openDebitForm(payment, info), /frame absent/);
  assert.deepEqual(attachments[1], ['MX debit form timeout before card input', 'image/png']);
  warning.isVisible = async () => true;
  await assert.rejects(openDebitForm(payment, info), /BEFORE_DEBIT_SELECTION/);
  assert.equal(attachments.length, 2);
});
