const test = require('node:test');
const assert = require('node:assert/strict');
const { executionPlan } = require('../../utils/dstExecution.cjs');
const { cartPath, assertPersisted, nativeModes, compositeTabs, homeOnly, verifySummary } = require('../../utils/dstCoGuestPickup.cjs');

test('CO pickup order is allowed only for a direct isolated S2 selection with both grants', () => {
  const id = 'SAM-24908';
  const env = { DST_ENVIRONMENT: 'S2', ALLOW_PAYMENT_SUBMIT: '1', ALLOW_ORDER_SUBMIT: '1' };
  function check(allow, targets, flags = env, directId = id) {
    const plan = executionPlan(['CO','--store','BASE_STORE','--priority','P2',...targets], flags, { directId });
    assert.equal(plan.childEnv.ALLOW_ORDER_SUBMIT, allow ? '1' : '0');
    assert.equal(plan.childEnv.ALLOW_PAYMENT_SUBMIT, allow ? '1' : '0');
    assert.equal(plan.childEnv.DST_DIRECT_ORDER_ID, allow ? id : '');
    assert.equal(plan.childEnv.ALLOW_PROFILE_WRITE, '0');
    assert.ok(plan.command.includes('--retries=0'));
  }
  check(true, ['--ids', id]);
  for (const key of Object.keys(env)) check(false, ['--ids', id], { ...env, [key]: undefined });
  check(false, ['--ids', id], { ...env, DST_ENVIRONMENT: 'S1' });
  check(false, ['--ids', id], env, 'SAM-24907');
  check(false, ['--ids', id], env, null);
  check(false, ['--ids', id, '--list']);
  check(false, [], { ...env, DST_TARGET_IDS: id });
  check(false, ['--ids', id + ',SAM-24907']);
});

test('A missing tab alone cannot qualify as home-only delivery', () => {
  const modes = clickAndCollect => nativeModes({ deliveryGroups: [{ deliveryModes: [{ code:'co-mode', clickAndCollect }] }] });
  const ready = { homeTab: 1, homeModes: 3, pickupTabs: 0, pickupControls: 0, alertsOrProgress: 0, native: modes(false) };
  assert.ok(homeOnly(ready));
  assert.equal(homeOnly({ ...ready, native: modes(true) }), false);
  assert.equal(homeOnly({ ...ready, native: modes(undefined) }), false);
  assert.equal(homeOnly({ ...ready, native: nativeModes({ deliveryGroups: [] }) }), false);
  for (const key of Object.keys(ready)) assert.equal(homeOnly({ ...ready, [key]: ready[key] ? 0 : 1 }), false);
});

test('CO S2 composite delivery requires both Entrega indicators and consistent native offers', async t => {
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const active = '<span role="tab" aria-selected="true" hidden>Entrega</span>';
  const home = '<div role="tab">Entrega a tu domicilio</div>';
  const read = async markup => {
    await page.setContent(markup);
    return compositeTabs(page);
  };
  const state = { homeTab: 0, homeModes: 1, pickupTabs: 0, pickupControls: 0,
    alertsOrProgress: 0, native: { count: 1, pickup: 0 }, compositeTabs: await read(home + active) };
  assert.equal(homeOnly(state), true);
  const grouped = { ...state, homeModes: 5, native: { count: 9, pickup: 0 } };
  assert.equal(homeOnly(grouped), true);
  for (const change of [{ native: { count: 9, pickup: 1 } }, { native: { count: 4, pickup: 0 } },
    { native: null }, { pickupControls: 1 }, { pickupTabs: 1 }, { alertsOrProgress: 1 }]) {
    assert.equal(homeOnly({ ...grouped, ...change }), false);
  }
  for (const markup of [home, active, active + home + home, home + active.replace('true', 'false'),
    home + active.replace('Entrega', 'Recoge'), active + home.replace('Entrega', 'Aviso'),
    active + home.replace('Entrega', 'Entrega o Recoge')]) {
    const tabs = await read(markup);
    assert.equal(homeOnly({ ...state, compositeTabs: tabs }), false);
    assert.equal(homeOnly({ ...grouped, compositeTabs: tabs }), false);
  }
  for (const change of [{ native: null }, { native: { count: 1, pickup: 1 } },
    { native: { count: 2, pickup: 0 } }, { homeModes: 0 }, { homeModes: 2 }, { pickupTabs: 1 },
    { pickupControls: 1 }, { alertsOrProgress: 1 }]) {
    assert.equal(homeOnly({ ...state, ...change }), false);
  }
});

test('Guest cart reads and store updates must be native requests for the same S2 CO cart', () => {
  const url = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/users/anonymous/carts/abc-12';
  const action = '/deliverymodes/updateDeliveryEntriesStorePickup';
  const request = (href, method = 'GET') => ({ url: () => href, method: () => method });
  const get = cartPath(request(url + '?lang=es_CO'));
  assert.ok(get);
  assert.equal(cartPath(request(url + action, 'POST'), action), get);
  assert.equal(cartPath(request(url + action), action), null);
  for (const invalid of [url.replace('s2-', 's1-'), url.replace('/co/', '/pe/'), url + '/entries', url.replace('anonymous','other')]) {
    assert.equal(cartPath(request(invalid)), null);
  }
});

test('Pickup requires matching collapsed text, store and the original single paid item before submission', () => {
  const cart = {
    code: 'test', entries: [{ product: { code: 'TV' }, quantity: 1 }],
    pickupStore: { name: 'Casa Samsung' }, pickupItemsQuantity: 1,
    totalPrice: { value: 123000, currencyIso: 'COP' },
  };
  verifySummary('Recoge entre 9 y 11', 'Casa Samsung');
  assert.throws(() => verifySummary('Envío regular', 'Casa Samsung'));
  assert.throws(() => verifySummary('Recoge', 'Other'));
  const original = assertPersisted(cart, 'TV');
  assert.deepEqual(assertPersisted(cart, 'TV', original), original);
  assert.throws(() => assertPersisted(cart, 'REF', original));
  for (const delta of [
    { code: 'other' }, { pickupItemsQuantity: 0 }, { deliveryMode: { pickup: false } },
    { pickupStore: { name: 'Other' } }, { totalPrice: { ...cart.totalPrice, value: 123001 } },
    { entries: [...cart.entries, ...cart.entries] },
  ]) assert.throws(() => assertPersisted({ ...cart, ...delta }, 'TV', original));
});
