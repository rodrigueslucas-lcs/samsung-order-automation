const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const source = fs.readFileSync('flows/mx/guestSticky.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replaceAll('export ', '');

function fixture({ offered = 1, enabled = true, reachesPayment = true, inline = true } = {}) {
  const events = [];
  const info = { annotations: [], attach: name => events.push(name) };
  const config = { baseUrl: new URL('https://stg2.shop.samsung.com/mx/') };
  const url = new URL('checkout/one?step=CHECKOUT_STEP_DELIVERY', config.baseUrl);
  const checkbox = {
    filter() { return this; }, count: () => offered,
    check() { events.push('recycling'); },
  };
  const delivery = { getByRole: () => checkbox };
  const next = {
    scrollIntoViewIfNeeded() { events.push('scroll'); },
    screenshot: () => Buffer.alloc(1),
  };
  const run = vm.runInNewContext(source + '\ncheckRecyclingAndPayment', {
    test: { step: (_, fn) => fn() },
    expect: value => ({
      toBeLessThanOrEqual: max => assert.ok(value <= max),
      toBeEnabled: () => assert.ok(enabled, 'disabled'),
      toBeChecked: () => assert.ok(events.includes('recycling')),
      toBeInViewport: () => assert.ok(events.includes('scroll')),
      toHaveURL: fn => assert.ok(fn(url), 'missing payment'),
    }),
    sampleViewport: () => Array(3).fill(inline ? { ratio: 0, position: null } :
      { ratio: 1, position: 'fixed', anchorVisible: true }),
    continueMxDeliveryToPaymentWithRecovery: (p, c, opts) => opts.selectMobileDelivery(p, c),
    selectMxStandardDeliveryAndContinue: async (_, __, opts) => {
      await opts.verifyDelivery();
      events.push('click');
      if (reachesPayment) url.searchParams.set('step', 'CHECKOUT_STEP_PAYMENT');
    },
    attachDeliveryViewport: () => events.push('payment'),
  });
  return { events, info, run: () => run({}, {}, config, info, delivery, next) };
}

test('MX S2 scrolls before clicking and records inline placement separately from navigation', async () => {
  for (const offered of [0, 1]) {
    const { events, info, run } = fixture({ offered, inline: !!offered });
    await run();
    assert.deepEqual(events, [...(offered ? ['recycling'] : []), 'scroll', 'Delivery Continue before click', 'click', 'payment']);
    assert.match(info.annotations.at(-1).description, offered ? /scrolls/ : /fixed/);
  }
});

test('MX S2 never certifies disabled or ambiguous controls or a missing payment transition', async () => {
  for (const opts of [{ enabled: false }, { offered: 2 }, { reachesPayment: false }]) {
    const { events, run } = fixture(opts);
    await assert.rejects(run());
    assert.equal(events.includes('payment'), false);
    assert.equal(events.includes('click'), opts.reachesPayment === false);
  }
});
