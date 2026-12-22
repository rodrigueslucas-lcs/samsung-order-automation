const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('basic order search distinguishes the complete number from suffixed rows in CO #32', async () => {
  const source = fs.readFileSync('pages/BackOfficeOrderPage.js', 'utf8')
    .replace(/^import .*;\r?\n/m, '').replace('export default class', 'class');
  const Orders = vm.runInNewContext(source + '\nBackOfficeOrderPage', { BackOfficePage: class {} });
  const orders = new Orders();
  const base = 'CO261217-79097182';
  const labels = [base + '_4', base + '_2', base, base + '_20'].map(id => 'Order Nr.: ' + id + ', Status: TEMPORARY');
  orders.ensureAdminBasicSearch = async () => ({ fill: async () => {}, locator: () => ({
    locator: () => ({ click: async () => {} }),
  }) });
  orders.waitForZkUpdate = action => action();
  orders.page = { getByRole(role, { name }) {
    assert.equal(role, 'row');
    const hits = labels.filter(label => name.test(label));
    return { hits, waitFor: async () => assert.equal(hits.length, 1) };
  } };
  for (const id of [base, base + '_2', base + '_4']) {
    const result = await orders.searchAdminOrder(id);
    assert.deepEqual(result.hits, ['Order Nr.: ' + id + ', Status: TEMPORARY']);
  }
});

test('advanced order search commits the value on blur and never submits a cleared criterion', async () => {
  const source = fs.readFileSync('pages/BackOfficeSearchPage.js', 'utf8')
    .replace(/^import .*;\r?$/gm, '').replace('export default class', 'class');
  const Orders = vm.runInNewContext(source + '\nBackOfficeSearchPage', {
    BackOfficeOrderPage: class {},
    expect: field => ({
      toBeEditable: async () => assert.ok(field.fill),
      toHaveValue: async value => assert.equal(await field.inputValue(), value),
    }),
  });
  const orders = new Orders();
  orders.waitForZkReady = async () => {};
  const code = 'CL000000-00000000';
  for (const resets of [0, 1, 2]) {
    let value = '', fills = 0;
    const field = {
      fill: async text => { fills++; value = text; },
      press: async key => { assert.equal(key, 'Tab'); if (fills <= resets) value = ''; },
      inputValue: async () => value,
    };
    const fill = orders.fillOrderCriterion(field, code);
    if (resets === 2) await assert.rejects(fill, { code: 'ERR_ASSERTION' });
    else { await fill; assert.equal(value, code); }
    assert.equal(fills, Math.min(2, resets + 1));
  }
});
test('the admin search query alone never proves that the matching editor is open', async () => {
  const source = fs.readFileSync('pages/BackOfficeOrderPage.js', 'utf8')
    .replace(/^import .*;\r?\n/m, '').replace('export default class', 'class');
  const Orders = vm.runInNewContext(source + '\nBackOfficeOrderPage', { BackOfficePage: class {} });
  const orders = new Orders();
  const code = 'PE000000-12345678';
  let editor = false, clicks = 0;
  orders.page = { locator(selector) {
    assert.ok(selector.startsWith('input[value="' + code + '"]'));
    const excludesQuery = selector.includes(':not([placeholder="Type to search"])') &&
      selector.includes(':not(.yw-advancedsearch input)');
    return { filter: () => ({ first: () => ({
      isVisible: async () => !excludesQuery || editor,
      waitFor: async () => assert.ok(editor),
    }) }) };
  } };
  const row = { scrollIntoViewIfNeeded: async () => {},
    getByText: () => ({ first: () => ({ isVisible: async () => false }) }),
    click: async () => { clicks++; editor = true; },
  };
  orders.waitForZkReady = async () => {};
  await orders.openAdminOrderByCode(code, row);
  assert.equal(clicks, 1);
  await orders.openAdminOrderByCode(code, row);
  assert.equal(clicks, 1);
});
