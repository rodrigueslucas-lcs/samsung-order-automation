const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('pages/BackOfficePage.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/^export default /gm, '').replace(/^export /gm, '');
const BackOfficePage = vm.runInNewContext(`${source}\nBackOfficePage;`, { BasePage: class {}, URL, URLSearchParams, process });

test('MX basic order search only recovers the exact S2 ZK error page once', async () => {
  const searchSource = fs.readFileSync('pages/BackOfficeSearchPage.js', 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/^export default /gm, '');
  const Search = vm.runInNewContext(`${searchSource}\nBackOfficeSearchPage;`, {
    BackOfficeOrderPage: class {}, URL, test: { step: (_, fn) => fn() },
    expect: value => ({ toBe: expected => assert.equal(value, expected) }),
  });
  for (const mode of ['success', 'other error', 'wrong host', 's1', 'persistent', 'recover']) {
    const search = new Search();
    search.url = mode === 's1' ? 'https://bo-s1-public.example/' : 'https://bo-s2-public.example/';
    let navigations = 0, reloads = 0, checks = 0;
    search.page = {
      url: () => mode === 'wrong host' ? 'https://other.example/' : search.url,
      getByText: text => ({ isVisible: async () => mode !== 'other error' && text === 'Error code 5: user error, server response.' }),
      getByRole: (_, options) => ({ isVisible: async () => options.name === 'Reload page', click: async () => reloads++ }),
    };
    search.expectPerspective = async role => { assert.equal(role, 'admin'); checks++; };
    search.openAdminOrders = async () => {
      navigations++;
      if (mode !== 'success' && (mode !== 'recover' || navigations === 1)) throw Error('navigation failed');
    };
    if (mode === 'success' || mode === 'recover') await search.openOrdersForBasicSearch();
    else await assert.rejects(search.openOrdersForBasicSearch(), /navigation failed/);
    const recovery = ['persistent', 'recover'].includes(mode) ? 1 : 0;
    assert.deepEqual([navigations, reloads, checks], [1 + recovery, recovery, recovery]);
  }
});

test('product search waits for its own delayed ZK click, ignoring thumbnail and foreign-target updates', async () => {
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const page = await browser.newPage();
    let submits = 0;
    await page.route('https://bo-s2.example/**', async route => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ contentType: 'text/html', body: `
        <button id="query">Search</button><div id="zk_proc" style="display:none">Processing...</div><div id="results"></div>
        <script>document.querySelector('button').onclick=async()=>{
          document.querySelector('#zk_proc').style.display='block';
          await fetch('/backoffice/zkau',{method:'POST',body:'cmd_0=onImageLoad&uuid_0=thumbnail'});
          await fetch('/backoffice/zkau',{method:'POST',body:'cmd_0=onClick&uuid_0=other-button'});
          await fetch('/backoffice/zkau',{method:'POST',body:'cmd_0=onChange&uuid_0=input&cmd_1=onClick&uuid_1=query'});
          document.querySelector('#results').textContent='SM-S918BZKILTL';
          document.querySelector('#zk_proc').style.display='none';
        }</script>` });
      const data = new URLSearchParams(request.postData());
      if (data.get('uuid_1') === 'query') { submits++; await new Promise(resolve => setTimeout(resolve, 250)); }
      return route.fulfill({ contentType: 'application/json', body: '{}' });
    });
    await page.goto('https://bo-s2.example/backoffice/');
    const catalogSource = fs.readFileSync('pages/BackOfficeCatalogPage.js', 'utf8')
      .replace(/^import .*;\r?\n/gm, '').replace('export default class BackOfficeCatalogPage', 'class BackOfficeCatalogPage');
    const Catalog = vm.runInNewContext(catalogSource + '\nBackOfficeCatalogPage;', { BackOfficePage });
    const catalog = Object.create(Catalog.prototype);
    catalog.page = page; catalog.url = page.url();
    const result = await catalog.submitProductSearch(page.getByRole('button', { name: 'Search' }), 'SM-S918BZKILTL');
    assert.equal(await result.innerText(), 'SM-S918BZKILTL');
    assert.equal(submits, 1);
    assert.equal(await page.locator('#zk_proc').isVisible(), false);
  } finally { await browser.close(); }
});

function scenario({ status = 200, failedBody = false, actionFails = false, timeout = 30000 } = {}) {
  const events = [];
  let listener, resolveResponse, predicate;
  const request = (host, method = 'POST') => ({ method: () => method, url: () => `https://${host}/backoffice/zkau` });
  const actual = request('bo-s2.example');
  const old = request('bo-s2.example');
  const bo = Object.create(BackOfficePage.prototype);
  bo.url = 'https://bo-s2.example/backoffice/';
  bo.page = {
    locator: selector => ({ waitFor: async ({ state, timeout: actualTimeout }) => { assert.equal(actualTimeout, timeout); assert.equal(selector, '#zk_proc'); assert.equal(state, 'hidden'); events.push('ui-ready'); } }),
    on: (_, callback) => { listener = callback; },
    off: (_, callback) => { assert.equal(callback, listener); events.push('listener-removed'); },
    waitForResponse: (check, options) => { assert.equal(options.timeout, timeout); predicate = check; return new Promise(resolve => { resolveResponse = resolve; }); },
  };
  const action = async () => {
    assert.equal(predicate({ request: () => old }), false, 'Ignore a response initiated before the action.');
    const foreign = request('foreign.example'); listener(foreign);
    assert.equal(predicate({ request: () => foreign }), false, 'Ignore a different BackOffice origin.');
    listener(actual);
    const response = { request: () => actual, ok: () => status === 200, status: () => status,
      finished: async () => { events.push('body-finished'); return failedBody ? new Error('body failed') : null; } };
    assert.equal(predicate(response), true);
    resolveResponse(response);
    if (actionFails) throw new Error('action failed');
  };
  return { run: () => bo.waitForZkUpdate(action, { timeout }), events };
}

test('slow read-only queries retain one action and the explicit response/UI deadline', async () => {
  const s = scenario({ timeout: 90000 });
  await s.run();
  assert.deepEqual(s.events, ['ui-ready', 'body-finished', 'ui-ready', 'listener-removed']);
});

test('BO tree native click and navigation AU share the bounded mask recovery budget', async () => {
  const bo = Object.create(BackOfficePage.prototype);
  let clicks = 0, updates = 0;
  bo.waitForZkReady = async () => {};
  bo.page = { getByRole: () => ({ waitFor: async () => {}, click: async options => {
    assert.equal(options.timeout, 90000); clicks++;
  } }) };
  bo.waitForZkUpdate = async (action, options) => { assert.equal(options.timeout, 90000); updates++; await action(); };
  await bo.openTreeRow('Order');
  assert.equal(clicks, 1); assert.equal(updates, 1);
});

for (const initial of ['true', 'false']) {
  test(`Order branch opening is idempotent from expanded=${initial}`, async () => {
    const bo = Object.create(BackOfficePage.prototype);
    let expanded = initial, clicks = 0, updates = 0;
    const row = { waitFor: async () => {}, getAttribute: async () => 'false',
      getByTitle: title => ({ isVisible: async () => title === 'Collapse' && expanded === 'true', click: async () => {
        assert.equal(title, 'Expand'); assert.equal(expanded, 'false'); clicks++; expanded = 'true';
      }, waitFor: async () => { assert.equal(title, expanded === 'true' ? 'Collapse' : 'Expand'); } }) };
    bo.page = { getByRole: () => row };
    bo.waitForZkReady = async () => {};
    bo.waitForZkUpdate = async action => { updates++; await action(); };
    await bo.ensureTreeBranchExpanded('Order');
    await bo.ensureTreeBranchExpanded('Order');
    assert.equal(expanded, 'true');
    assert.equal(clicks, initial === 'false' ? 1 : 0);
    assert.equal(updates, clicks);
  });
}

test('BO waits for the initiated AU body and unblocked UI, ignoring unrelated responses', async () => {
  const s = scenario(); await s.run();
  assert.deepEqual(s.events, ['ui-ready', 'body-finished', 'ui-ready', 'listener-removed']);
});

for (const [options, pattern] of [[{ status: 500 }, /HTTP 500/], [{ failedBody: true }, /did not finish/], [{ actionFails: true }, /action failed/]]) {
  test(`BO propagates update failure and removes its listener: ${pattern}`, async () => {
    const s = scenario(options); await assert.rejects(s.run(), pattern);
    assert.equal(s.events.at(-1), 'listener-removed');
    assert.equal(s.events.filter(e => e === 'ui-ready').length, 1);
  });
}
