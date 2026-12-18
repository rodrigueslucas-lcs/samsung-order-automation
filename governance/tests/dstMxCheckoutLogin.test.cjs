const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkout, accountResponse } = require('../../utils/dstMxCheckoutLogin.cjs');

test('checkout login requires a real MX S2 checkout step after the redirect', () => {
  const route = 'https://stg2.shop.samsung.com/mx/checkout/one?step=CHECKOUT_STEP_DELIVERY';
  assert.ok(checkout(new URL(route)));
  for (const url of [route.replace('stg2.', ''), route.replace('/mx/', '/pe/'), route + '&step=bad', route.split('?')[0],
    'https://account.samsung.com/iam/', 'https://stg2.shop.samsung.com/mx/guestlogin/checkout']) {
    assert.equal(checkout(new URL(url)), false);
  }
});

test('checkout login rejects guest, anonymous and other market identity responses', () => {
  const url = new URL('https://s2-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/mx/users/current');
  for (const data of [null, {}, { uid: 'anonymous' }, { uid: 'Guest' }, { uid: '  ' }, { uid: 'buyer', guest: true }]) {
    assert.equal(accountResponse(url, data), false);
  }
  assert.ok(accountResponse(url, { uid: 'buyer' }));
  assert.equal(accountResponse(new URL(url.href.replace('/mx/', '/cl/')), { uid: 'buyer' }), false);
});

test('MX uses only the approved primary flow and never submits again after a challenge', async () => {
  const { signInAtCheckout } = require('../../utils/dstMxCheckoutLogin.cjs');
  const page = { url: () => 'https://account.samsung.com/iam/signin' };
  let submissions = 0;
  const options = {
    env: {}, log() {},
    credentials(scope) {
      assert.deepEqual(scope, { market: 'mx', slot: 'primary' });
      return { configured: true };
    },
    async complete(actual, opts) {
      assert.equal(actual, page);
      assert.equal(opts.market, 'mx');
      assert.equal(opts.hostname, 'stg2.shop.samsung.com');
      submissions++;
      opts.log('CAPTCHA/MFA requires human completion.');
    },
  };
  assert.equal((await signInAtCheckout(page, options)).operatorAssisted, true);
  for (const env of [{ MX_AUTH_MANUAL: '1' }, { MX_AUTH_SLOT: 'second' }]) {
    await signInAtCheckout(page, { ...options, env, credentials: () => assert.fail() });
  }
  await assert.rejects(signInAtCheckout({ url: () => 'https://stg2.shop.samsung.com/co/' }, options), /ORIGIN_REQUIRED/);
  assert.equal(submissions, 1);
});
