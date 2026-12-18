const { test } = require('node:test');
const assert = require('node:assert/strict');
const { getCoQstConfig } = require('../../config/markets/co');
const { assertInteractiveRun, accountEndpoint, isRegistered, checkout } = require('../../utils/dstCoCheckoutLogin.cjs');

test('CO checkout login requires a headed S2 base run without order or payment authorization', () => {
  const cfg = getCoQstConfig({ ENVIRONMENT: 'S2' });
  const env = { TEST_MARKET: 'CO', TEST_SUITE: 'DST', TEST_STORE: 'BASE_STORE', BROWSER_MODE: 'headed' };
  assertInteractiveRun(cfg, env);
  for (const invalid of [{ TEST_MARKET: 'MX' }, { TEST_SUITE: 'QST' }, { TEST_STORE: 'EPP' },
    { ALLOW_PAYMENT_SUBMIT: '1' }, { ALLOW_ORDER_SUBMIT: '1' }]) {
    assert.throws(() => assertInteractiveRun(cfg, { ...env, ...invalid }), /CO_DST_LOGIN_S2_ONLY/);
  }
  for (const invalid of [{ environment: 'S1' }, { setupUrl: cfg.cartUrl }, { pdpUrl: cfg.baseUrl },
    { baseUrl: new URL('https://shop.samsung.com/co/') }]) {
    assert.throws(() => assertInteractiveRun({ ...cfg, ...invalid }, env), /CO_DST_LOGIN_S2_ONLY/);
  }
  assert.throws(() => assertInteractiveRun(cfg, { ...env, BROWSER_MODE: 'headless' }), /REQUIRES_HEADED/);
});

test('a guest login URL, foreign store or incomplete checkout step cannot prove a CO login', () => {
  const route = 'https://stg2.shop.samsung.com/co/checkout/one?step=CHECKOUT_STEP_DELIVERY';
  assert.ok(checkout(new URL(route)));
  for (const url of [route.replace('stg2.', ''), route.replace('/co/', '/pe/'), route.split('?')[0],
    route + '&step=other', route + '_INVALID', 'https://stg2.shop.samsung.com/co/guestlogin/checkout']) {
    assert.equal(checkout(new URL(url)), false);
  }
});

test('only CO S2 current-user data can prove registered identity', () => {
  const route = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/users/current';
  assert.ok(accountEndpoint(new URL(route)));
  for (const url of [route.replace('/co/', '/cl/'), route.replace('s2-', 's1-'), route + '/carts']) {
    assert.equal(accountEndpoint(new URL(url)), false);
  }
  assert.ok(isRegistered({ uid: 'buyer' }));
  for (const user of [null, {}, { uid: 'anonymous' }, { uid: 'guest' }, { uid: '  ' },
    { uid: 'buyer', type: 'Guest' }, { uid: 'buyer', guest: true }, { uid: 'buyer', anonymous: true }]) {
    assert.equal(isRegistered(user), false);
  }
});

test('CO checkout invokes the existing primary login exactly once and reports the human gate', async () => {
  const {signInAtCheckout} = require('../../utils/dstCoCheckoutLogin.cjs');
  const page = {url:()=> 'https://account.samsung.com/iam/signin'};
  let calls=0;
  const opts = {env:{}, credentials:scope=>{
    assert.deepEqual(scope,{market:'co',slot:'primary'});
    return {configured:true};
  }, log:()=>{}, complete:async (p,options)=>{
    calls++;
    assert.equal(p,page);
    assert.equal(options.hostname,'stg2.shop.samsung.com');
    assert.equal(options.credentials.configured,true);
    options.log('CAPTCHA/MFA requires human completion.');
  }};
  assert.equal((await signInAtCheckout(page,opts)).operatorAssisted,true);
  assert.equal(calls,1);
  for (const env of [{CO_AUTH_MANUAL:'1'},{CO_AUTH_SLOT:'second'}]) {
    assert.equal((await signInAtCheckout(page,{...opts,env,credentials:()=>assert.fail()})).operatorAssisted,true);
  }
  await assert.rejects(signInAtCheckout({url:()=> 'https://account.samsung.com.invalid/iam/'},opts), /ORIGIN_REQUIRED/);
  assert.equal(calls,1);
  await assert.rejects(signInAtCheckout(page,{...opts,complete:async()=>{
    throw Object.assign(Error('sensitive argument'), {code:'AUTH_SECURITY_BLOCKED'});
  }}), e=>e.message==='SAMSUNG_ACCOUNT_SECURITY_BLOCKED');
  await assert.rejects(signInAtCheckout(page,{...opts,complete:async()=>{throw Error('sensitive argument')}}),
    e=>e.message==='CO_CHECKOUT_SIGN_IN_FAILED');
});
