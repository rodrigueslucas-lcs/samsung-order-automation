// Chromium owns the desktop size in a visible window, including after a
// monitor change. Keep the deterministic dimensions for headless evidence.
function nativeDesktop(env = process.env, argv = process.argv) {
  if (argv.includes('--headed') || argv.includes('--debug')) return true;
  if (env.BROWSER_MODE) return env.BROWSER_MODE === 'headed';
  return env.MX_QST_HEADLESS !== '1' && (!env.CI || env.MX_QST_HEADLESS === '0');
}

function desktopOptions(viewport, native = nativeDesktop()) {
  return native
    ? { viewport: null, screen: undefined, deviceScaleFactor: undefined, isMobile: undefined }
    : { viewport };
}

async function setDesktopViewport(page, viewport) {
  // setViewportSize would put a native window back into fixed emulation.
  if (page.viewportSize() !== null) await page.setViewportSize(viewport);
}

module.exports = { nativeDesktop, desktopOptions, setDesktopViewport };
