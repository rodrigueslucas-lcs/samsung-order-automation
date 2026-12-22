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
  assert.equal(autoApprovedTotal('Total\n$650.00'), 650);
  assert.equal(autoApprovedTotal('Total MXN $700'), 700);
  for (const invalid of ['Subtotal $600', 'Total $0', 'Total $700.01', 'Total $1,200', 'Total $650 USD', 'Total $600 $100']) {
    assert.throws(() => autoApprovedTotal(invalid), /AUTO_APPROVAL_TOTAL/);
  }
});
