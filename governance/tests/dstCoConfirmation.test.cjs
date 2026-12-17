const { test } = require('node:test');
const assert = require('node:assert/strict');
const { executionPlan } = require('../../utils/dstExecution.cjs');

const id = 'SAM-24916';
const args = ['CO','--store','BASE_STORE','--priority','P2'];
const env = { DST_ENVIRONMENT: 'S2', ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1', DST_DIRECT_ORDER_ID: id };
function check(allowed, argv, flags = env, directId = id) {
  const run = executionPlan([...args, ...argv], flags, { directId });
  assert.equal(run.childEnv.ALLOW_PAYMENT_SUBMIT, allowed ? '1' : '0');
  assert.equal(run.childEnv.ALLOW_ORDER_SUBMIT, allowed ? '1' : '0');
  assert.equal(run.childEnv.DST_DIRECT_ORDER_ID, allowed ? directId : '');
  assert.equal(run.childEnv.ALLOW_PROFILE_WRITE, '0');
  assert.ok(run.command.includes('--retries=0'));
}

test('CO S2 home delivery needs an exact individual match and both explicit grants', () => {
  const home = 'SAM-24907';
  check(true, ['--ids', home], env, home);
  for (const key of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT', 'DST_ENVIRONMENT']) {
    check(false, ['--ids', home], { ...env, [key]: undefined }, home);
  }
  check(false, ['--ids', home], { ...env, DST_ENVIRONMENT: 'S1' }, home);
  check(false, ['--ids', home], env, id);
  check(false, ['--ids', home], env, null);
  check(false, ['--ids', home, '--list'], env, home);
  check(false, [], { ...env, DST_TARGET_IDS: home }, home);
  check(false, ['--ids', home + ',' + home], env, home);
  check(false, ['--ids', home + ',' + id], env, home);
});

test('CO S2 review receipt needs an exact individual match and both explicit grants', () => {
  const review = 'SAM-24918';
  check(true, ['--ids', review], env, review);
  for (const key of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT', 'DST_ENVIRONMENT']) {
    check(false, ['--ids', review], { ...env, [key]: undefined }, review);
  }
  check(false, ['--ids', review], { ...env, DST_ENVIRONMENT: 'S1' }, review);
  check(false, ['--ids', review], env, id);
  check(false, ['--ids', review], env, null);
  check(false, ['--ids', review, '--list'], env, review);
  check(false, [], { ...env, DST_TARGET_IDS: review }, review);
  check(false, ['--ids', review + ',' + review], env, review);
  check(false, ['--ids', review + ',' + id], env, review);
});

test('CO S2 debit payment needs an exact individual match and both explicit grants', () => {
  const debit = 'SAM-24913';
  check(true, ['--ids', debit], env, debit);
  for (const key of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT', 'DST_ENVIRONMENT']) {
    check(false, ['--ids', debit], { ...env, [key]: undefined }, debit);
  }
  check(false, ['--ids', debit], { ...env, DST_ENVIRONMENT: 'S1' }, debit);
  check(false, ['--ids', debit], env, id);
  check(false, ['--ids', debit], env, null);
  check(false, ['--ids', debit, '--list'], env, debit);
  check(false, [], { ...env, DST_TARGET_IDS: debit }, debit);
  check(false, ['--ids', debit + ',' + debit], env, debit);
  check(false, ['--ids', debit + ',' + id], env, debit);
});

test('CO S2 order confirmation can submit with both explicit grants', () => {
  check(true, ['--ids', id]);
  for (const key of ['ALLOW_PAYMENT_SUBMIT', 'ALLOW_ORDER_SUBMIT', 'DST_ENVIRONMENT']) {
    check(false, ['--ids', id], { ...env, [key]: undefined });
  }
  check(false, ['--ids', id], { ...env, DST_ENVIRONMENT: 'S1' });
  check(false, ['--ids', 'SAM-24881'], env, 'SAM-24881');
});

test('Discovery, implicit selection, duplicates and multi-case launches cannot submit', () => {
  check(false, ['--ids', id, '--list']);
  check(false, [], { ...env, DST_TARGET_IDS: id });
  check(false, ['--ids', id], env, null);
  check(false, ['--ids', id + ',' + id]);
  check(false, ['--ids', id + ',SAM-24881']);
});

test('CO debit requires a non-empty unambiguous provider quote', () => {
  const { debitQuote } = require('../../utils/coDebit.cjs');
  const url = 'https://api.mercadopago.com/v1/payment_methods/installments';
  const debit = { payment_type_id: 'debit_card' };
  const credit = { payment_type_id: 'credit_card' };
  assert.equal(debitQuote(url, [debit]), true);
  for (const data of [null, {}, [], [credit], [debit,credit], [{}]]) assert.equal(debitQuote(url, data), false);
  assert.equal(debitQuote(url.replace('installments','search'), [debit]), false);
  assert.equal(debitQuote(url.replace('.com','.com.example'), [debit]), false);
});

test('CO confirmation mail requires direct, single S2 run, both grants and email consent', () => {
  const email = 'SAM-24917';
  const flags = { ...env, VALIDATE_ORDER_EMAIL:'1' };
  check(true, ['--ids',email], flags, email);
  check(false, ['--ids',email], env, email);
  check(false, ['--ids',email,'--list'], flags, email);
  check(false, ['--ids',email], {...flags, DST_ENVIRONMENT:'S1'}, email);
  check(false, ['--ids',email], flags, null);
  check(false, ['--ids',email + ',' + id], flags, email);
});
