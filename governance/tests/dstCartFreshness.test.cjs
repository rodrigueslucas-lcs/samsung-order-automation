const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { expect: nativeExpect } = require('@playwright/test');

const load = file => fs.readFileSync(file, 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export (?=(?:async )?function)/g, '');
const url = 'https://stg2.shop.samsung.com/co/cart';
const apiUrl = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/co/users/current/carts/current';
const body = quantity => ({ entries: [{ entryNumber: 0, product: { code: 'APPROVED' }, quantity }], appliedProductPromotions: [], appliedOrderPromotions: [] });
const response = (request, quantity, value = apiUrl) => ({ request: () => request, url: () => value, status: () => 200, ok: () => true, json: async () => body(quantity) });

function fixture({ failNavigation = false, foreignNavigation = false } = {}) {
  const page = new EventEmitter();
  const frame = { url: () => foreignNavigation ? 'https://foreign.example/cart' : url };
  page.mainFrame = () => frame;
  const expect = value => value === page ? { toHaveURL: async check => assert.equal(check(new URL(url)), true) } : nativeExpect(value);
  expect.poll = (check, options) => nativeExpect.poll(check, { ...options, timeout: 500 });
  const observeCart = vm.runInNewContext(load('flows/smb/dstQuickWinAssertions.js') + '\nobserveCart;', { expect, URL });
  const refresh = vm.runInNewContext(load('flows/smb/dstCartPromotions.js') + '\nrefreshCommercialCart;', { expect, URL, observeCart });
  const old = { method: () => 'GET' }, fresh = { method: () => 'GET' };
  let timer;
  page.goto = async () => {
    page.emit('request', old); // Already-started request from the old document.
    if (failNavigation) throw Error('NATIVE_NAVIGATION_FAILED');
    page.emit('framenavigated', { url: () => url }); // An iframe cannot arm the reader.
    page.emit('response', response(old, 35));
    page.emit('framenavigated', frame);
    page.emit('request', fresh);
    page.emit('response', response(old, 35)); // Late response after the new document committed.
    timer = setTimeout(() => page.emit('response', response(fresh, 36)), 30);
  };
  return { page, refresh: () => refresh(page, { cartUrl: url }, { environment: 'S2' }, { market: 'CO', store: 'BASE_STORE' }), close: () => clearTimeout(timer) };
}

test('fresh commercial cart waits for its new-document request, ignoring an older in-flight response', async () => {
  const f = fixture();
  try {
    const result = await f.refresh();
    assert.equal(result.entries[0].quantity, 36);
    for (const event of ['request', 'framenavigated', 'response']) assert.equal(f.page.listenerCount(event), 0);
  } finally { f.close(); }
});

test('failed or foreign document navigation cannot claim an old cart and always detaches listeners', async () => {
  for (const options of [{ failNavigation: true }, { foreignNavigation: true }]) {
    const f = fixture(options);
    try {
      await assert.rejects(f.refresh());
      for (const event of ['request', 'framenavigated', 'response']) assert.equal(f.page.listenerCount(event), 0);
    } finally { f.close(); }
  }
});

test('the optional request filter cannot admit another market, and the default observer retains its contract', async () => {
  const expect = nativeExpect;
  const observe = vm.runInNewContext(load('flows/smb/dstQuickWinAssertions.js') + '\nobserveCart;', { expect, URL });
  for (const filter of [undefined, () => true]) {
    const page = new EventEmitter(), request = { method: () => 'GET' };
    const reader = observe(page, 'CO', 'S2', { includeEntries: true, ...(filter ? { acceptRequest: filter } : {}) });
    page.emit('response', { ...response(request, 9, apiUrl.replace('/co/', '/mx/')), json: () => assert.fail('foreign response must never be read') });
    page.emit('response', response(request, 2));
    assert.equal((await reader.read()).entries[0].quantity, 2);
    reader.stop(); assert.equal(page.listenerCount('response'), 0);
  }
  assert.throws(() => observe(new EventEmitter(), 'CO', 'S2', { acceptRequest: true }), /FILTER_INVALID/);
});
