const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { expect } = require('@playwright/test');
const { knownInlineDelivery } = require('../../flows/smb/mobileDeliveryBlocker.cjs');

function fixture({ inline = false, omitCart = false } = {}) {
  const calls = [];
  const page = {
    viewportSize: () => ({ width:390, height:844 }),
    evaluate: async () => true,
    getByRole: () => ({ filter: () => 'cart' }),
  };
  const sandbox = {
    process: { env:{} }, test:{step:(_, run) => run()},
    expect: value => ({
      toBe: expected => expect(value).toBe(expected),
      toEqual: expected => expect(value).toEqual(expected),
      toHaveURL: async () => assert.equal(value,page),
      toBeEnabled: async () => assert.ok(['cart','delivery'].includes(value)),
    }),
    withDstGuestScenario: (_, info, market, id, run) => {
      assert.equal(market,'PE');
      assert.equal(id,'SAM-25108');
      return run(page, {});
    },
    preparePeGuestDelivery: async (_, config, options) => {
      if (!omitCart) await options.observeStage('cart');
      return { checkout:{ paymentContinueButton:{filter:()=>'delivery'} } };
    },
    proveSticky: async (_, button, label, info, market) => {
      assert.equal(market,'PE');
      calls.push(button);
      if (inline && button === 'delivery') throw Error('inline');
    },
  };
  const source = fs.readFileSync('flows/pe/dstGuestSticky.js','utf8')
    .replace(/^import .*;\r?\n/gm,'').replaceAll('export ','');
  const api = vm.runInNewContext(source + '\n({peStickyIdentity, verifyPeGuestSticky})', sandbox);
  return { ...api, calls };
}

test('PE sticky keeps the registered default and requires an explicit valid identity', () => {
  const { peStickyIdentity } = fixture();
  assert.equal(peStickyIdentity(),'registered');
  assert.equal(peStickyIdentity('guest'),'guest');
  assert.throws(() => peStickyIdentity('other'),/IDENTITY_INVALID/);
});

test('PE guest must prove both CTAs before payment and cannot inherit a CO/MX exemption', async () => {
  const ready = fixture();
  await ready.verifyPeGuestSticky({}, {});
  assert.deepEqual(ready.calls,['cart','delivery']);
  await assert.rejects(fixture({omitCart:true}).verifyPeGuestSticky({},{}));
  await assert.rejects(fixture({inline:true}).verifyPeGuestSticky({},{}),/inline/);
  assert.equal(knownInlineDelivery('PE','SAM-25108 mobile','https://stg2.shop.samsung.com/pe/checkout/one?step=CHECKOUT_STEP_DELIVERY',[]),false);
});
