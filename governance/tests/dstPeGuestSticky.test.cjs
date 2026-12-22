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

function mobileS2({ inline = false, wrongMarket = false, missingMethod = false, blocked = false } = {}) {
  const calls = [];
  const samples = [0, 0.5, 1].map(fraction => ({
    scroll: Math.round(fraction * 2449), anchorVisible: !inline, position: inline ? null : 'fixed',
    ratio: !inline || fraction === 0.5 ? 1 : 0,
  }));
  let market = 'pe', step = 'CART';
  const cartUrl = new URL('https://stg2.shop.samsung.com/pe/cart');
  const next = {
    filter() { return next; },
    async scrollIntoViewIfNeeded() { calls.push('scroll'); },
    async click() { calls.push('continue'); step = 'PAYMENT'; if (wrongMarket) market = 'mx'; },
  };
  const method = {};
  const page = {
    viewportSize: () => ({ width: 390, height: 844 }),
    evaluate: async () => true,
    getByRole(role, { name }) {
      assert.equal(role, 'button');
      if (name.test('Continuar')) return { filter: () => 'cart' };
      assert.ok(name.test('Tarjeta de Crédito / Débito'));
      return method;
    },
  };
  const info = { async attach(label, data) {
    assert.equal(label, 'PE guest checkout navigation');
    assert.deepEqual(JSON.parse(data.body), { paymentMethodsVisible: true, paymentSubmitted: false, deliveryClicks: 1 });
    calls.push('proof');
  } };
  const sandbox = {
    test: { step: (_, run) => run() },
    expect: value => ({
      toBe: expected => assert.equal(value, expected),
      toEqual: expected => expect(value).toEqual(expected),
      toBeEnabled: async () => assert.ok(value === next || value === 'cart'),
      toBeInViewport: async ({ ratio }) => { assert.equal(ratio, 0.99); if (blocked) throw Error('unreachable'); },
      toHaveURL: async condition => {
        const url = step === 'CART' ? cartUrl :
          new URL('https://stg2.shop.samsung.com/' + market + '/checkout/one?step=CHECKOUT_STEP_' + step);
        if (typeof condition === 'function') assert.ok(condition(url), 'wrong route');
        else assert.ok(condition.test(url.href));
      },
      toBeVisible: async () => { assert.equal(value, method); if (missingMethod) throw Error('no method'); },
    }),
    withDstGuestScenario: (_, __, market, id, run) => run(page, { environment: 'S2', cartUrl }),
    preparePeGuestDelivery: async (_, __, options) => {
      await options.observeStage('cart');
      step = 'DELIVERY';
      return { checkout: { paymentContinueButton: next } };
    },
    proveSticky: async (_, button) => { assert.equal(button, 'cart'); calls.push('cart'); },
    sampleViewport: async (_, button) => { assert.equal(button, next); calls.push('samples'); return samples; },
    attachDeliveryViewport: async () => calls.push('viewport'),
  };
  const source = fs.readFileSync('flows/pe/dstGuestSticky.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replaceAll('export ', '');
  const shared = fs.readFileSync('flows/smb/qstMobileCheckout.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replaceAll('export ', '');
  sandbox.assertStickySamples = vm.runInNewContext(shared + '\nassertStickySamples', { expect });
  const run = vm.runInNewContext(source + '\nverifyPeGuestSticky', sandbox);
  return { calls, run: () => run({}, info) };
}

test('PE S2 scrolls after measuring, advances once, then independently rejects inline geometry', async () => {
  const fixed = mobileS2(), inline = mobileS2({ inline: true });
  await fixed.run();
  await assert.rejects(inline.run(), /must stay in the mobile viewport/);
  for (const scenario of [fixed, inline]) {
    assert.deepEqual(scenario.calls, ['cart', 'samples', 'scroll', 'viewport', 'continue', 'proof']);
  }
});

test('PE S2 cannot report navigation from a clipped CTA, a wrong storefront or a URL alone', async () => {
  for (const options of [{ blocked: true }, { wrongMarket: true }, { missingMethod: true }]) {
    const scenario = mobileS2(options);
    await assert.rejects(scenario.run(), /unreachable|wrong route|no method/);
    assert.equal(scenario.calls.includes('proof'), false);
    assert.equal(scenario.calls.filter(call => call === 'continue').length, options.blocked ? 0 : 1);
  }
});
