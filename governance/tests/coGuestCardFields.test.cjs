const test = require('node:test');
const assert = require('node:assert/strict');
const { watchPreparation } = require('../../flows/co/guestCardFields.cjs');

const request = (status = 200, error = null) => ({
  response: async () => ({ status: () => status, finished: async () => error }),
});

function fixture(overrides = {}) {
  const snapshots = [];
  const info = { attach: async (_, data) => snapshots.push(JSON.parse(data.body)) };
  const selector = value => {
    const match = /^iframe\[name="(cardNumber|expirationDate|securityCode)"\]$/.exec(value);
    if (!match) throw Error('Unexpected selector');
    return match[1];
  };
  const payment = {
    locator: value => ({ isVisible: async () => overrides[selector(value)]?.visible !== false }),
    frameLocator: value => ({
      locator: id => {
        const field = selector(value);
        assert.equal(id, '#' + field);
        return {
          isVisible: async () => overrides[field]?.rendered !== false,
          isEditable: async () => overrides[field]?.editable !== false,
        };
      },
    }),
  };
  let reads = 0;
  const page = { locator: value => {
    reads++;
    if (value === '[data-activestepname="CHECKOUT_STEP_PAYMENT"]') return payment;
    return { count: async () => overrides[selector(value)]?.count ?? 1 };
  } };
  return { page, info, snapshots, reads: () => reads };
}

test('SAM-24921 observes one existing preparation and waits for its successful finish before checking fields', async () => {
  const gate = watchPreparation();
  const { page, info, snapshots, reads } = fixture();
  let finish;
  const completed = new Promise(resolve => { finish = resolve; });
  gate.observe({ response: async () => ({ status: () => 200, finished: () => completed }) });
  assert.throws(() => gate.observe(request()), /DUPLICATE_PREPARATION/);
  const waiting = gate.waitForFields(page, info, 3000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads(), 0);
  finish(null);
  await waiting;
  assert.deepEqual(snapshots, [{ preparation: 'complete', status: 200,
    editable: { cardNumber: true, expirationDate: true, securityCode: true } }]);
});

test('SAM-24921 refuses missing, failed or incomplete UPP without inspecting inputs or reporting payloads', async () => {
  for (const response of [null, request(503), request(200, Error('private')),
    { response: async () => null }, { response: async () => { throw Error('private'); } }]) {
    const gate = watchPreparation();
    const { page, info, snapshots, reads } = fixture();
    if (response) gate.observe(response);
    await assert.rejects(gate.waitForFields(page, info, 250), /CO_UPP_PREPARATION_NOT_CONFIRMED/);
    assert.equal(reads(), 0);
    assert.equal(snapshots.length, 1);
    assert.doesNotMatch(JSON.stringify(snapshots), /private/);
  }
});

test('SAM-24921 rejects missing, duplicate, hidden and incomplete hosted fields without a native input fallback', async () => {
  for (const [field, state] of [['cardNumber', { count: 0 }], ['cardNumber', { count: 2 }],
    ['securityCode', { visible: false }], ['expirationDate', { rendered: false }],
    ['securityCode', { editable: false }]]) {
    const gate = watchPreparation();
    const { page, info, snapshots } = fixture({ [field]: state });
    gate.observe(request());
    await assert.rejects(gate.waitForFields(page, info, 400), /CO_UPP_HOSTED_FIELDS_NOT_READY/);
    assert.equal(snapshots[0].editable[field], false);
    assert.equal(snapshots[0].status, 200);
  }
});
