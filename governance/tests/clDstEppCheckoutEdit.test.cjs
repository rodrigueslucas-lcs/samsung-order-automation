const test = require('node:test');
const assert = require('node:assert/strict');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { addressScope } = require('../../utils/dstAddressContracts.cjs');
const { saveCheckoutPair } = require('../../flows/cl/clCheckoutEdit.cjs');
const policy = require('../../utils/clDstEppCheckoutEdit.cjs');

const info = { title:'SAM-24854 @dst @cl @epp @p2' };
const config = { market:'CL', program:'alianzas', authSlot:'primary', environment:'S2',
  rootUrl:new URL(policy.root), cartUrl:new URL('cart', policy.root),
  sku:'TEST', pdpUrl:new URL('p/TEST', policy.root) };
const env = { ALLOW_PROFILE_WRITE:'1', TEST_MARKET:'CL', TEST_SUITE:'DST', TEST_STORE:'EPP',
  DST_PRIORITY:'P2', ENVIRONMENT:'S2', DST_ENVIRONMENT:'S2', ALLOW_PAYMENT_SUBMIT:'0',
  ALLOW_ORDER_SUBMIT:'0', ALLOW_REWARDS_REDEEM:'0' };
const reads = { scope:addressScope(config, { market:'CL', store:'EPP' }) };
const delivery = policy.root + 'checkout/one?step=CHECKOUT_STEP_DELIVERY';

test('SAM-24854 runner resolves a single write spec and never grants profile writes during discovery', () => {
  const args = ['CL','--store','EPP','--priority','P2','--ids',policy.id];
  const run = executionPlan(args, { DST_ENVIRONMENT:'S2', ALLOW_PROFILE_WRITE:'1' }, { directId:policy.id });
  assert.equal(run.cases.length, 1);
  assert.equal(run.cases[0].spec, 'tests/markets/cl/dst/epp/checkout-edit.spec.js');
  assert.equal(run.cases[0].writesProfile, true);
  assert.equal(run.submit, false);
  policy.assertScope(config, info, run.childEnv);
  const discovery = executionPlan([...args,'--list'], env, { directId:policy.id });
  assert.equal(discovery.childEnv.ALLOW_PROFILE_WRITE, '0');
  assert.throws(() => policy.assertScope(config, info, discovery.childEnv), /PROFILE_WRITE/);
});

test('Alianzas profile edits reject a different target, repeated execution and financial permissions', () => {
  policy.assertScope(config, info, env);
  for (const change of [{ ALLOW_PROFILE_WRITE:'0' }, { ALLOW_PROFILE_WRITE:undefined },
    { TEST_MARKET:'PE' }, { TEST_SUITE:'QST' }, { TEST_STORE:'BASE_STORE' }, { DST_PRIORITY:'P1' },
    { ENVIRONMENT:'S1' }, { DST_ENVIRONMENT:'S1' }, { DST_DIRECT_ORDER_ID:policy.id },
    { ALLOW_ORDER_SUBMIT:'1' }, { ALLOW_PAYMENT_SUBMIT:'1' }, { ALLOW_REWARDS_REDEEM:'1' },
    { ALLOW_CRONJOB_RUN:'1' }]) {
    assert.throws(() => policy.assertScope(config, info, { ...env, ...change }), /PROFILE_WRITE|SCOPE_REQUIRED/);
  }
  for (const change of [{ market:'CO' }, { environment:'S1' }, { authSlot:'second' },
    { program:'other' }, { apiSite:'cl' }, { rootUrl:new URL('https://stg2.shop.samsung.com/cl/') },
    { cartUrl:new URL('/cl/cart', policy.root) }, { sku:'OTHER' }, { pdpUrl:null }]) {
    assert.throws(() => policy.assertScope({ ...config, ...change }, info, env), /SCOPE_REQUIRED|PRODUCT_REQUIRED/);
  }
  for (const change of [{ retry:1 }, { repeatEachIndex:1 }, { title:'SAM-248540 @dst' }]) {
    assert.throws(() => policy.assertScope(config, { ...info, ...change }, env), /SCOPE_REQUIRED/);
  }
});

test('Only the Alianzas S2 delivery screen and matching native account API can start the edit', () => {
  policy.assertDelivery(delivery, reads);
  for (const url of [delivery.replace('DELIVERY','PAYMENT'), delivery.replace('stg2.', 'stg.'),
    delivery.replace('multistore/alianzas/alianzas/', '')]) {
    assert.throws(() => policy.assertDelivery(url, reads), /DELIVERY_REQUIRED/);
  }
  assert.throws(() => policy.assertDelivery(delivery, { scope:{ api:policy.api.replace('/alianzas/','/cl/') } }),
    /DELIVERY_REQUIRED/);
});

test('Missing owner proof stops before any form, profile read or mutation', async () => {
  const previous = process.env;
  try {
    process.env = { ...env };
    const page = { url:() => delivery };
    const stop = () => assert.fail('Unexpected checkout interaction');
    const alianzas = { config, info, continueToPayment:stop, verifyOwner:async () => { throw Error('OWNER_MISMATCH'); } };
    await assert.rejects(saveCheckoutPair(page, reads, {}, stop, { edit:true }), /ADDRESS_SCOPE_REQUIRED/);
    await assert.rejects(saveCheckoutPair(page, reads, {}, stop, { alianzas }), /ADAPTER_REQUIRED/);
    await assert.rejects(saveCheckoutPair(page, reads, {}, stop, { edit:true, alianzas }), /OWNER_MISMATCH/);
  } finally {
    process.env = previous;
  }
});
