const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('flows/co/guestSticky.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replaceAll('export ', '');

function fixture({ touch = true, failAt } = {}) {
  const stages = [], info = { annotations: [] };
  const config = { environment: 'S2', baseUrl: new URL('https://stg2.shop.samsung.com/co/') };
  const cart = { continueButton: { enabled: true } };
  let url = new URL('cart', config.baseUrl);
  const next = {
    filter({ visible }) { assert.equal(visible, true); return this; },
    async waitFor({ state }) { assert.equal(state, 'visible'); },
  };
  const page = {
    viewportSize: () => ({ width: 390, height: 844 }),
    evaluate: async () => touch,
    locator(selector) {
      assert.equal(selector, '[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      return { getByRole(role, { name }) {
        assert.equal(role, 'button');
        assert.match('Continuar con el pago', name);
        return next;
      }};
    },
  };
  const sandbox = {
    process: { env: {} },
    test: { step: (_, run) => run() },
    expect: value => ({
      toEqual: expected => assert.deepEqual(value, { ...expected }),
      toBe: expected => assert.equal(value, expected),
      toBeEnabled: async () => assert.equal(value.enabled, true),
      toHaveURL: async check => assert.ok(check(url)),
    }),
    withDstGuestScenario: async (_, __, market, id, run) => {
      assert.equal(market, 'CO');
      assert.equal(id, 'SAM-24925');
      await run(page, config);
    },
    proveSticky: async (p, button, label, details, market) => {
      assert.equal(p, page);
      assert.equal(details, info);
      assert.equal(market, 'CO');
      assert.equal(button, label === 'Cart checkout' ? cart.continueButton : next);
      stages.push(label);
      if (label === failAt) throw Error('inline button');
    },
  };
  const api = vm.runInNewContext(source + '\n({ coStickyIdentity, checkCoGuestSticky })', sandbox);
  const run = () => api.checkCoGuestSticky({}, info, {
    cart: async (_, cfg) => { assert.equal(cfg.setupUrl, null); return cart; },
    coGuestCheckout: async (_, c) => { assert.equal(c, cart); stages.push('guest'); },
    fillCoGuestContact: async () => {
      stages.push('contact');
      url = new URL('checkout/one?step=CHECKOUT_STEP_DELIVERY', config.baseUrl);
    },
  });
  return { ...api, run, stages };
}

test('CO sticky defaults to registered and accepts guest only in S2', () => {
  const { coStickyIdentity } = fixture();
  for (const env of ['S1', 'S2']) {
    assert.equal(coStickyIdentity(env), 'registered');
    assert.equal(coStickyIdentity(env, 'registered'), 'registered');
    assert.throws(() => coStickyIdentity(env, ''), /CO_STICKY_IDENTITY_INVALID/);
  }
  assert.throws(() => coStickyIdentity('S1', 'guest'), /CO_STICKY_IDENTITY_INVALID/);
  assert.equal(coStickyIdentity('S2', 'guest'), 'guest');
});

test('CO mobile guest proves both buttons using the shared assertion and stops at Delivery', async () => {
  const { run, stages } = fixture();
  await run();
  assert.deepEqual(stages, ['Cart checkout', 'guest', 'contact', 'Checkout payment navigation']);
  await assert.rejects(fixture({ touch: false }).run());
  const failedCart = fixture({ failAt: 'Cart checkout' });
  await assert.rejects(failedCart.run(), /inline button/);
  assert.deepEqual(failedCart.stages, ['Cart checkout']);
  await assert.rejects(fixture({ failAt: 'Checkout payment navigation' }).run(), /inline button/);
});
