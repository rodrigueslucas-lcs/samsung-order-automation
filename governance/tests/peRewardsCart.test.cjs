const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { withPeRewardsCart } = require('../../utils/peRewardsCart.cjs');

const api = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts/current';
const config = { environment: 'S2', baseUrl: new URL('https://stg2.shop.samsung.com/pe/'), sku: 'SM-F741BLBKPEO' };
config.cartUrl = new URL('cart', config.baseUrl);

function fixture() {
  const entry = {
    entryNumber: 0, product: { code: config.sku }, quantity: 1,
    addToCartTime: '2026-12-18T14:55:55.910+0000', giveAway: false, isServiceEntry: false,
  };
  const cart = { type: 'cartWsDTO', code: 'cart', guid: 'guid', entries: [structuredClone(entry)] };
  const page = new EventEmitter();
  const deletes = [];
  const request = {
    fetch: async read => ({ status: () => 200, url: read.url, json: async () => structuredClone(cart) }),
    delete: async (url, opts) => {
      deletes.push(url);
      assert.equal(opts.maxRedirects, 0);
      cart.entries = [];
      return { ok: () => true };
    },
  };
  page.context = () => ({ request });
  page.waitForTimeout = async () => {};
  const add = () => page.emit('response', {
    url: () => api + '/entries?lang=es_PE', ok: () => true, request: () => ({ method: () => 'POST' }),
    json: async () => ({ statusCode: 'success', quantityAdded: 1, entry }),
  });
  const run = (after = () => {}, count = 1) => withPeRewardsCart(page, config, async remember => {
    page.emit('request', { url: () => api, method: () => 'GET' });
    for (let i = 0; i < count; i++) add();
    await remember();
    after(cart);
  });
  return { page, run, request, deletes, cart };
}

test('PE #24 Rewards restores its one unit only after assertions, before both Trade tests', async () => {
  const { run, deletes, cart, page } = fixture();
  await run(() => assert.deepEqual(deletes, []));
  assert.deepEqual(deletes, [api + '/entries/0']);
  assert.deepEqual(cart.entries, []);
  assert.deepEqual(page.eventNames(), []);
});

test('PE Rewards preserves replacements, extra products, ambiguous additions, payment and failure evidence', async () => {
  for (const change of [
    c => { c.guid = 'replacement'; },
    c => { c.code = 'other'; },
    c => { c.entries[0].addToCartTime = '2026-12-18T14:55:56.910+0000'; },
    c => { c.entries[0].product.code = 'another'; },
    c => { c.entries[0].quantity = 2; },
    c => { c.entries[0].giveAway = true; },
    c => { c.entries.push(c.entries[0]); },
    c => { c.paymentInfo = {}; },
  ]) {
    const { run, deletes, page } = fixture();
    await assert.rejects(run(change), /PRESERVED/);
    assert.deepEqual(deletes, []);
    assert.deepEqual(page.eventNames(), []);
  }
  const { run, deletes, page } = fixture();
  for (const count of [0, 2]) await assert.rejects(run(undefined, count), /ADD_PRESERVED/);
  await assert.rejects(run(() => { throw Error('tooltip failed'); }), /tooltip failed/);
  await assert.rejects(run(() => page.emit('request', {
    url: () => api + '/submitOrder?lang=es_PE', method: () => 'POST',
  })), /PRESERVED/);
  assert.deepEqual(deletes, []);
  assert.deepEqual(page.eventNames(), []);
});

test('PE Rewards checks persistence without a second mutation', async () => {
  const { run, request } = fixture();
  let attempts = 0;
  request.delete = async () => { attempts++; return { ok: () => true }; };
  await assert.rejects(run(), /did not persist/);
  assert.equal(attempts, 1);
});
