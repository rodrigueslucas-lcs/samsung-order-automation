const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { chromium } = require('@playwright/test');
const choice = require('../../utils/qstPdpChoice.cjs');
const business = require('../../utils/eppBusinessAssertions.cjs');
const storefront = require('../../flows/smb/storefrontAccess');

for (const [market, id, next, file] of [
  ['PE', 'SAM-25061', 'SAM-25062', 'safe-reuse'],
  ['CL', 'SAM-24790', 'SAM-24791', 'official-p1'],
]) {
  const rootUrl = new URL('https://stg2.shop.samsung.com/' + market.toLowerCase() + '/');
  const cfg = { market, environment: 'S2', baseUrl: rootUrl, rootUrl, sku: 'QA-A',
    plpUrl: new URL('c/list', rootUrl), pdpUrl: new URL('p/QA-A', rootUrl), cartUrl: new URL('cart', rootUrl) };
  test(id + ' rejects direct PDP, cart and other stores as PLP inputs', () => {
    for (const url of [null, cfg.pdpUrl, cfg.cartUrl, new URL('multistore/demo/', rootUrl), new URL('/mx/list', rootUrl)]) {
      assert.throws(() => choice.listing(cfg, url));
    }
  });
  test(id + ' selects the listed SKU without requiring a different variant and propagates missing cart proof', async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      const actions = [];
      let code = 'QA-A', present = true, callback;
      await page.exposeFunction('chosen', () => { actions.push('chosen'); });
      await page.route('**/*', route => {
        const url = route.request().url();
        if (url === cfg.plpUrl.href) return route.fulfill({ contentType: 'text/html', body: '<a href="' + cfg.pdpUrl.href + '">Listed</a>' });
        if (url === cfg.pdpUrl.href) return route.fulfill({ contentType: 'text/html', body:
          '<main><span>QA-A</span><div class="product-variant"><button class="bttn selected" data-modelcode="' + code + '" onclick="chosen()">Black</button></div></main>' });
        return route.abort();
      });
      const register = (_, fn) => { callback = fn; };
      register.setTimeout = () => {};
      register.step = (_, fn) => fn();
      class ProductPage {
        async addConfiguredPdpToCart(options) {
          assert.equal(options.waitForCartMutation, true);
          actions.push('add');
          await page.evaluate(url => history.pushState({}, '', url), cfg.cartUrl.href);
        }
      }
      class CartPage {
        constructor(_, options) { assert.equal(options.sku, cfg.sku); }
        async validateProductInCart() { if (!present) throw Error('SKU absent'); actions.push('cart'); }
      }
      const flow = fs.readFileSync('flows/smb/qstPdpCart.js', 'utf8').replace(/^import .*;$/gm, '').replace('export ', '');
      const source = fs.readFileSync('tests/markets/' + market.toLowerCase() + '/qst/base-store/' + file + '.spec.js', 'utf8');
      const body = source.slice(source.indexOf('test("' + id + ' '), source.indexOf('test("' + next + ' '));
      vm.runInNewContext(flow + '\n' + body, { URL, ProductPage, CartPage, business, choice, storefront, test: register,
        config: () => cfg, requirePeProductConfig: () => cfg, recordOfficialEvidence() {},
        process: { env: { [market + '_QST_PLP_URL']: cfg.plpUrl.href } } });
      await callback({ page }, {});
      assert.deepEqual(actions, ['chosen', 'add', 'cart']);
      present = false;
      await assert.rejects(callback({ page }, {}), /SKU absent/);
      actions.length = 0;
      code = 'OTHER';
      await assert.rejects(callback({ page }, {}), /VARIANT_SKU_MISMATCH/);
      assert.deepEqual(actions, []);
    } finally { await browser.close(); }
  });
}
