const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');
const { watchPeAdd } = require('../../utils/peAddResponse.cjs');
const carts = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/users/current/carts';
const hang = () => new Promise(() => {});

function scenario() {
  const page = new EventEmitter();
  const watch = watchPeAdd(page, 'TEST', 15);
  const prior = { type: 'cartWsDTO', code: 'test', guid: 'cart', totalItems: 0, entries: [] };
  const row = { product: { code: 'TEST' }, quantity: 1, giveAway: false, isServiceEntry: false };
  const after = { ...prior, totalItems: 1, entries: [row] };
  let reads = 0, disposals = 0;
  page.context = () => ({ request: { get: async (url, options) => {
    assert.equal(url, carts + '/current?fields=FULL&lang=es_PE&curr=PEN');
    assert.equal(options.maxRedirects, 0);
    reads++;
    return { status: () => 200, json: async () => after, dispose: async () => disposals++ };
  } } });
  const capture = (cart = prior) => page.emit('response', {
    url: () => carts, status: () => 201, request: () => ({ method: () => 'POST' }), json: async () => cart,
  });
  const request = {
    method: () => 'POST', url: () => carts + '/current/entries?lang=es_PE',
    postDataJSON: () => ({ quantity: 1, product: { code: 'TEST' } }),
    failure: () => ({ errorText: 'net::ERR_ABORTED' }),
  };
  const response = {
    ok: () => true, status: () => 200, request: () => request, finished: hang,
    json: async () => ({ statusCode: 'success', entry: row }),
  };
  return { page, watch, prior, row, after, capture, request, response, counts: () => [reads, disposals] };
}

test('PE accepts a finished Add only for its native success and exact product', async () => {
  const { watch, response, counts } = scenario();
  watch.beforeClick();
  response.finished = async () => null;
  await watch.confirm(response);
  for (const body of [null, { statusCode: 'error' }, { statusCode: 'success', entry: { product: { code: 'OTHER' } } }]) {
    response.json = async () => body;
    await assert.rejects(watch.confirm(response), /did not confirm/);
  }
  assert.deepEqual(counts(), [0, 0]);
});

for (const phase of ['finished', 'json']) test('PE bounded ' + phase + ' recovery requires a proven empty to single unit delta', async () => {
  const { page, watch, capture, response, after, counts } = scenario();
  capture();
  watch.beforeClick();
  assert.equal(page.listenerCount('response'), 0);
  capture(after);
  if (phase === 'json') { response.finished = async () => null; response.json = hang; }
  await watch.confirm(response);
  assert.deepEqual(counts(), [1, 1]);
  assert.throws(() => watch.beforeClick(), /not be repeated/);
});

test('PE rejects unacknowledged or ambiguous Add without a replay or readback', async () => {
  for (const wrong of [
    s => { s.response = null; },
    s => { s.response.status = () => 201; },
    s => { s.request.failure = () => null; },
    s => { s.request.failure = () => ({ errorText: 'net::ERR_FAILED' }); },
    s => { s.request.url = () => carts.replace('/pe/', '/mx/') + '/current/entries'; },
    s => { s.request.postDataJSON = () => ({ product: { code: 'OTHER' }, quantity: 1 }); },
    s => { s.request.postDataJSON = () => ({ product: { code: 'TEST' }, quantity: 2 }); },
    s => { s.prior.entries.push(s.row); },
    s => { s.prior.guid = ''; },
    s => { s.prior.totalItems = 1; },
    s => { s.capture = () => {}; },
  ]) {
    const s = scenario();
    wrong(s);
    s.capture();
    s.watch.beforeClick();
    await assert.rejects(s.watch.confirm(s.response), /not be repeated/);
    assert.deepEqual(s.counts(), [0, 0]);
  }
});

test('PE rejects cart changes, gift, service, extra lines and the wrong product after an abort', async () => {
  for (const wrong of [
    s => { s.after.code = 'other'; }, s => { s.after.guid = 'other'; },
    s => { s.row.giveAway = true; }, s => { s.row.isServiceEntry = true; },
    s => { s.row.quantity = 2; }, s => { s.after.entries.push(s.row); },
    s => { s.row.product.code = 'OTHER'; }, s => { s.after.totalItems = 0; },
  ]) {
    const s = scenario();
    wrong(s);
    s.capture();
    s.watch.beforeClick();
    await assert.rejects(s.watch.confirm(s.response), /not be repeated/);
    assert.deepEqual(s.counts(), [1, 1]);
  }
});

test('PE ProductPage still requires rendered readback and never clicks Add twice on missing evidence', async () => {
  const source = fs.readFileSync('pages/ProductPage.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace('export default class ProductPage', 'class ProductPage');
  const Product = vm.runInNewContext(source + '\nProductPage;', {
    URL, BasePage: class { constructor(page) { this.page = page; } },
    productPdpReadiness: require('../../utils/productPdpReadiness.cjs'),
    peAddResponse: { watchPeAdd: (page, sku) => watchPeAdd(page, sku, 15) },
  });
  for (const mode of ['fresh', 'existing', 'empty-ui', 'no-response']) {
    const s = scenario();
    const pdpUrl = 'https://stg2.shop.samsung.com/pe/p/TEST';
    let clicks = 0, reads = 0, post;
    const button = {
      filter() { return this; }, first() { return this; }, waitFor: async () => {},
      scrollIntoViewIfNeeded: async () => {},
      click: async () => { clicks++; post(mode === 'no-response' ? null : s.response); },
    };
    Object.assign(s.page, {
      getByRole: () => ({ getByRole: () => button }),
      waitForResponse: () => new Promise(resolve => { post = resolve; }),
      waitForEvent: hang, waitForTimeout: hang,
    });
    s.watch.dispose();
    const product = new Product(s.page, {
      pdpUrl, sku: 'TEST', cartUrl: 'https://stg2.shop.samsung.com/pe/cart',
      cartReadback: async () => { reads++; return mode !== 'empty-ui'; },
    });
    product.safeGoto = async () => s.capture(mode === 'existing' ? s.after : s.prior);
    const run = product.addConfiguredPdpToCart({ waitForCartMutation: true });
    if (mode === 'fresh') await run;
    else await assert.rejects(run, /not be repeated/);
    assert.equal(clicks, 1);
    assert.equal(reads, ['fresh', 'empty-ui'].includes(mode) ? 1 : 0);
    assert.equal(s.page.listenerCount('response'), 0);
  }
});
