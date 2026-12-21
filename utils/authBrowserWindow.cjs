// Chrome exposes worker and tab descriptors alongside the frontend page.
// Those descriptors are not independently closeable UI windows.
const isDevToolsFrontend = target => target.url.startsWith('devtools://') && ['page','other'].includes(target.type);

async function closeAuthDevTools(cdp, targets, {pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)), quietReads=1}={}) {
  const readTargets = async () => (await cdp.send('Target.getTargets', { filter: [{ exclude: false }] })).targetInfos;
  let current = targets || await readTargets();
  const requested = new Set();
  let closed = 0;
  let emptyReads = 0;
  for (let check = 0; check < 20; check++) {
    // Restored frontends may appear after the first snapshot. Request each
    // close once, then verify destruction without closing the inspected tab.
    for (const { targetId } of current.filter(isDevToolsFrontend)) {
      if (requested.has(targetId)) continue;
      requested.add(targetId);
      try {
        const result = await cdp.send('Target.closeTarget', { targetId });
        if (result?.success !== false) closed++;
      } catch (error) {
        if (!/No target with given id|Target closed|Target with given id not found/i.test(String(error.message))) throw error;
      }
    }
    current = await readTargets();
    emptyReads = current.some(isDevToolsFrontend) ? 0 : emptyReads + 1;
    if (emptyReads >= quietReads) return closed;
    if (check < 19) await pause(100);
  }
  throw Object.assign(new Error('Dedicated auth DevTools frontend did not close.'), {code:'AUTH_DEVTOOLS_CLOSE_FAILED'});
}

async function prepareAuthBrowserWindow(page, { closeDevTools = true } = {}) {
  const browser = page.context().browser();
  const cdp = await browser.newBrowserCDPSession();
  try {
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ exclude: false }] });
    if (closeDevTools) {
      await closeAuthDevTools(cdp, targetInfos);
    }
    const windows = new Map();
    for (const target of targetInfos) {
      if (target.type !== 'page' || target.url.startsWith('devtools://')) continue;
      try {
        const { windowId, bounds } = await cdp.send('Browser.getWindowForTarget', { targetId: target.targetId });
        windows.set(windowId, bounds);
      } catch (error) {
        // Restored/background targets may have no native window. Inspect the
        // remaining targets of this dedicated browser rather than aborting login.
        if (!/Browser window not found|No target with given id|Target closed/i.test(String(error.message))) throw error;
      }
    }
    if (!windows.size) throw new Error('The auth browser has no visible native window; reopen the dedicated Chrome profile.');
    for (const [windowId, bounds] of windows) {
      if (['minimized', 'fullscreen'].includes(bounds.windowState)) {
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
      }
      if (bounds.windowState !== 'maximized') {
        await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'maximized' } });
      }
      const current = await cdp.send('Browser.getWindowBounds', { windowId });
      if (current.bounds.windowState !== 'maximized') throw new Error('The auth Chrome window did not remain maximized.');
    }
    await page.bringToFront();
    // Chrome can restore a docked frontend asynchronously after focus.
    // Require a quiet interval on the dedicated browser before handing it off.
    if (closeDevTools) await closeAuthDevTools(cdp, undefined, {quietReads: 6});
  } finally {
    await cdp.detach();
  }
}

async function hasNativeAuthWindow(browser) {
  const cdp = await browser.newBrowserCDPSession();
  try {
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ exclude: false }] });
    for (const target of targetInfos) {
      if (target.type !== 'page' || target.url.startsWith('devtools://')) continue;
      try {
        await cdp.send('Browser.getWindowForTarget', { targetId: target.targetId });
        return true;
      } catch (error) {
        if (!/Browser window not found|No target with given id|Target closed/i.test(String(error.message))) throw error;
      }
    }
    return false;
  } finally { await cdp.detach(); }
}

module.exports = { prepareAuthBrowserWindow, hasNativeAuthWindow, closeAuthDevTools };
