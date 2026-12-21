const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const scope = require('../../utils/mxStorefrontScope.cjs');
const receipts = require('../../utils/dstEppReceipt.cjs');
const { getEppConfig } = require('../../config/markets/epp');
const { plan } = require('../../utils/samRunner.cjs');

const config = getEppConfig('MX', { ENVIRONMENT: 'S2' });
const id = 'SAM-25041';
const { env } = plan(['sam', id, '--env=S2'], { ALLOW_ORDER_SUBMIT: '1', ALLOW_PAYMENT_SUBMIT: '1' });
const info = { title: id + ' @dst', attach() {} };
function load(path, symbol, overrides = {}) {
  const source = fs.readFileSync(path, 'utf8').replace(/^import .+;\r?\n/gm, '').replace(/^export /gm, '');
  return vm.runInNewContext(source + '\n' + symbol, { URL, ...overrides });
}

test('MX EPP pickup cannot consume a Base Store or other programme acknowledgement', () => {
  const match = load('flows/mx/dstGuestPickup.js', 'mxCartWrite');
  const root = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pymesmx/users/current/carts/current/';
  const reply = (url, method = 'POST') => ({ url: () => url, request: () => ({ method: () => method }) });
  for (const path of ['deliverymodes/updateDeliveryEntriesStorePickup', 'checkout/update']) {
    const valid = match(path, 'pymesmx');
    assert.equal(valid(reply(root + path + '?lang=es_MX')), true);
    assert.equal(valid(reply(root + path, 'GET')), false);
    for (const site of ['mx', 'alianzas', 'pymesmx2']) {
      assert.equal(valid(reply(root.replace('pymesmx', site) + path)), false);
    }
    assert.equal(valid(reply(root.replace('s2-', 's1-') + path)), false);
    assert.equal(match(path)(reply(root + path)), false);
  }
});

test('MX EPP rejects mixed delivery, missing pickup or a mismatched order before opening the store', async () => {
  for (const [options, title = info.title, direct = id] of [
    [{ mxHomeProof: {}, mxPickupProof: {} }],
    [{ mxHomeProof: {} }],
    [{ mxPickupProof: {}, kind: 'cash' }],
    [{ mxPickupProof: {} }, 'SAM-25040 @dst'],
    [{ mxPickupProof: {} }, info.title, 'SAM-25040'],
  ]) {
    const probe = load('flows/eppPaymentPrerequisites.js', 'probeEppPaymentPrerequisites', {
      test: { info: () => ({ title }) }, process: { env: { DST_DIRECT_ORDER_ID: direct } },
    });
    await assert.rejects(probe(null, config, options), /MX_EPP_PICKUP_SCOPE_REQUIRED/);
  }
});

function fixture({ wrongStore, changedAfterReload, selected = true } = {}) {
  const root = wrongStore ? 'https://stg2.shop.samsung.com/mx/' : config.rootUrl.href;
  let step = 'DELIVERY';
  const page = {
    url: () => root + 'checkout/one?step=CHECKOUT_STEP_' + step,
    locator: selector => selector,
  };
  const make = load('flows/mx/dstEppPickup.js', 'createMxEppPickupProof', {
    scope, receipts: { assertReceiptRun: (i, cfg, key) => receipts.assertReceiptRun(i, cfg, key, env) },
    selectMxPickupAndContinue: async (p, checkout, i, base, site) => {
      assert.equal(base.href, config.rootUrl.href);
      assert.equal(site, 'pymesmx');
      step = 'PAYMENT';
      return { storePickup: true, pickupStoreMatched: selected };
    },
    assertMxPickupSummary: async selector => {
      assert.equal(selector, '[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      if (changedAfterReload) throw Error('Pickup summary changed');
    },
  });
  return make(page, config, info);
}

test('MX EPP requires a successful address lookup, correct route and matching pickup through provider readiness', async () => {
  const lookup = { lookupStatus: 200 };
  await assert.rejects(fixture().selectAndContinue({}, { lookupStatus: 400 }), /LOOKUP_REQUIRED/);
  await assert.rejects(fixture({ wrongStore: true }).selectAndContinue({}, lookup), /configured staging/);
  await assert.rejects(fixture({ selected: false }).selectAndContinue({}, lookup), /NOT_PROVEN/);
  const changed = fixture({ changedAfterReload: true });
  await changed.selectAndContinue({}, lookup);
  await assert.rejects(changed.beforePayment(), /summary changed/);
  assert.throws(() => changed.assertComplete(), /NOT_PROVEN/);
  const proof = fixture();
  await assert.rejects(proof.beforePayment(), /PAYMENT_REQUIRED/);
  await proof.selectAndContinue({}, lookup);
  await assert.rejects(proof.selectAndContinue({}, lookup), /ALREADY_STARTED/);
  assert.throws(() => proof.assertComplete(), /NOT_PROVEN/);
  await proof.beforePayment();
  assert.deepEqual({ ...proof.assertComplete() }, { storePickup: true, pickupStoreMatched: true });
  await assert.rejects(proof.beforePayment(), /PAYMENT_REQUIRED/);
});
