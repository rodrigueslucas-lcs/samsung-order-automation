const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const viewport = require('../../utils/desktopViewport.cjs');
const source = fs.readFileSync('playwright.config.js', 'utf8')
  .replace(/^import .*;\r?\n/gm, '')
  .replace('export default defineConfig(', 'const configuration = defineConfig(');
function config(env) {
  return vm.runInNewContext(`${source}\nconfiguration`, {
    process: { env }, devices: { 'Desktop Chrome': {} },
    desktopViewport: { ...viewport, nativeDesktop: () => viewport.nativeDesktop(env, []) },
    mxQstScope: { MX_BASE_P1_IDS: [] }, defineConfig: value => value,
  });
}
test('CO visible desktop follows the window, while headless keeps deterministic dimensions', () => {
  const co = { TEST_MARKET: 'CO', TEST_SUITE: 'P1/QST' };
  const headed = config({ ...co, BROWSER_MODE: 'headed' });
  assert.equal(headed.projects.find(p => p.name === 'chromium').use.viewport, null);
  assert.equal(headed.use.launchOptions.devtools, false);
  const { width, height } = config({ ...co, BROWSER_MODE: 'headless' }).use.viewport;
  assert.deepEqual([width, height], [1440, 900]);
});
for (const video of ['0', '1']) {
  test(`CO P1 keeps Chrome and the requested video setting (${video})`, () => {
    const result = config({ TEST_MARKET: 'CO', TEST_SUITE: 'P1/QST', PW_VIDEO: video });
    assert.equal(result.use.channel, 'chrome');
    assert.equal(result.timeout,120000);
    assert.equal(result.use.video === 'off', video === '0');
  });
}
test('other market browser selection is preserved', () => {
  for (const market of ['MX', 'PE', 'CL']) {
    assert.equal(config({ TEST_MARKET: market, PW_VIDEO: '1' }).use.channel, undefined);
    assert.equal(config({ TEST_MARKET: market, PW_VIDEO: '1' }).timeout,30000);
    assert.equal(config({ TEST_MARKET: market, PW_VIDEO: '0' }).use.channel, 'chrome');
  }
});

test('CL official campaign retains evidence teardown budget without changing its browser or other suites', () => {
  const cl = config({ TEST_MARKET: 'CL', TEST_SUITE: 'P1/QST', TEST_STORE: 'BASE_STORE', PW_VIDEO: '1' });
  assert.equal(cl.timeout, 120000);
  assert.equal(cl.use.channel, undefined);
  assert.equal(config({ TEST_MARKET: 'CL', TEST_SUITE: 'DST' }).timeout, 30000);
  assert.equal(config({ TEST_MARKET: 'PE', TEST_SUITE: 'P1/QST' }).timeout, 30000);
  assert.equal(config({ TEST_MARKET: 'CL', TEST_SUITE: 'P1/QST', TEST_STORE: 'EPP' }).timeout, 30000);
});
