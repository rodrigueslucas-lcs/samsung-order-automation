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
