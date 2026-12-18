const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nativeDesktop, desktopOptions, setDesktopViewport } = require('../../utils/desktopViewport.cjs');

test('visible desktop follows the window without device emulation', async () => {
  for (const market of ['CL', 'MX', 'PE', 'CO']) {
    const env = { TEST_MARKET: market, BROWSER_MODE: 'headed', MX_QST_HEADLESS: '0' };
    assert.equal(nativeDesktop(env, []), true);
    const options = desktopOptions({width:1920,height:1080}, true);
    assert.equal(options.viewport, null);
    assert.equal(options.deviceScaleFactor, undefined);
    assert.equal(options.screen, undefined);
  }
  await setDesktopViewport({viewportSize:()=>null, setViewportSize:()=>assert.fail('fixed override')}, {width:1920,height:1080});
});

test('headless evidence keeps its requested resolution and local flags take precedence',async()=>{
  assert.equal(nativeDesktop({CI:'1'},[]),false);
  assert.equal(nativeDesktop({MX_QST_HEADLESS:'1'},[]),false);
  assert.equal(nativeDesktop({CI:'1'},['--headed']),true);
  assert.equal(nativeDesktop({BROWSER_MODE:'headless'},[]),false);
  const viewport={width:1440,height:900};
  assert.deepEqual(desktopOptions(viewport,false),{viewport});
  let recorded;
  await setDesktopViewport({viewportSize:()=>({width:1280,height:720}),setViewportSize:v=>{recorded=v;}},viewport);
  assert.deepEqual(recorded,viewport);
});
