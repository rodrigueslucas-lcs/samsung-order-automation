const { test } = require('node:test');
const assert = require('node:assert/strict');
const { waitForCoShippingForm } = require('../../flows/co/shippingReadiness.cjs');

function shippingFixture(error, roots) {
  const calls = [];
  const delivery = {
    locator() { return this; }, or() { return this; }, first() { return this; },
    filter(options) { assert.deepEqual(options, { visible: true }); return this; },
    async waitFor(options) {
      assert.deepEqual(options, { state: 'visible', timeout: 30000 });
      calls.push('wait');
      if (error) throw error;
    },
    async evaluateAll(read) { calls.push('snapshot'); return read(roots); },
  };
  return { calls, delivery };
}

const timeout = Object.assign(new Error('original failure'), { name: 'TimeoutError' });

test('CO mobile captures only counters, distinguishes hidden fields and preserves the timeout', async () => {
  const control = visible => ({
    get value() { throw Error('field read'); },
    get textContent() { throw Error('text read'); },
    checkVisibility: () => visible, getBoundingClientRect: () => ({ width: 10, height: 10 }),
  });
  const root = { querySelectorAll: selector => ({
    'mat-select[name="regionIso"]': [control(false)],
    '[role="tab"]': [control(true), control(true)],
  })[selector] || [] };
  const { calls, delivery } = shippingFixture(timeout, [root]);
  const reports = [];
  await assert.rejects(waitForCoShippingForm(delivery, {
    attach: (name, data) => reports.push({ name, ...data }),
  }), error => error === timeout);
  assert.deepEqual(calls, ['wait', 'snapshot']);
  assert.equal(reports.length, 1);
  assert.equal(reports[0].name, 'co-mobile-delivery-controls');
  assert.equal(reports[0].contentType, 'application/json');
  const empty = { total: 0, visible: 0 };
  assert.deepEqual(JSON.parse(reports[0].body), {
    deliveryRoots: 1, department: { total: 1, visible: 0 }, tabs: { total: 2, visible: 2 },
    newAddress: empty, pickup: empty, selects: empty, terms: empty, progress: empty, alerts: empty,
  });
});

test('CO preserves the timeout on a missing section or a failed reporter', async () => {
  const { delivery } = shippingFixture(timeout, []);
  let count;
  await assert.rejects(waitForCoShippingForm(delivery, {
    attach: async (_, data) => { count = JSON.parse(data.body).deliveryRoots; throw Error('reporter'); },
  }), error => error === timeout);
  assert.equal(count, 0);
});

test('CO shipping success, unrelated errors and callers without diagnostics never take a snapshot', async () => {
  for (const error of [null, new Error('other'), timeout]) {
    const { calls, delivery } = shippingFixture(error);
    const result = waitForCoShippingForm(delivery, error === timeout ? undefined : {});
    if (error) await assert.rejects(result, actual => actual === error);
    else await result;
    assert.deepEqual(calls, ['wait']);
  }
});
