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
