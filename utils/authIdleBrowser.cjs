// Call only for an owned dedicated profile after its refresh has ended.
// A login challenge, activation form or unrelated tab must survive failure.
async function closeIdleAuthBrowser(browser, { market, environment, rootUrl, identityEntryUrl, humanRequired = false }) {
  if (!['mx','pe','co','cl'].includes(market) || !['S1','S2'].includes(environment)) throw Error('Invalid idle auth identity.');
  const origin = environment === 'S2' ? 'https://stg2.shop.samsung.com' : 'https://stg.shop.samsung.com';
  const root = new URL(rootUrl || `/${market}/`, origin);
  if (root.origin !== origin || !root.pathname.startsWith(`/${market}/`)) throw Error('Idle auth cleanup must stay in its staging market.');
  const idlePaths = new Set(['/getcookie.html',root.pathname]);
  if (identityEntryUrl) {
    const entry = new URL(identityEntryUrl);
    if (entry.origin !== origin || ![`/${market}`,`/${market}/`].includes(entry.pathname) || entry.search || entry.hash || entry.username || entry.password) throw Error('Idle auth identity entry must be its configured staging market home.');
    idlePaths.add(entry.pathname);
  }
  if (humanRequired || !browser?.isConnected()) return false;
  const pages = browser.contexts().flatMap(context => context.pages());
  if (!pages.length) return false;
  for (const page of pages) {
    if (page.isClosed()) continue;
    const value = page.url();
    if (value.startsWith('devtools://')) continue;
    if (value === 'about:blank' || value === 'chrome-error://chromewebdata/') continue;
    let url; try { url = new URL(value); } catch { return false; }
    if (url.origin !== origin || !idlePaths.has(url.pathname)) return false;
    // An activation/email/code form on the storefront is also a human gate.
    const gate = page.locator('input[type="email"],input[type="password"],input[autocomplete="one-time-code"],input[inputmode="numeric"]').filter({ visible: true });
    if (await gate.count()) return false;
  }
  const cdp = await browser.newBrowserCDPSession();
  try { await cdp.send('Browser.close'); }
  catch (error) { if (browser.isConnected()) throw error; }
  return true;
}
// An ended, recorded programme denial is different from an active human
// handoff. Close only the exact dedicated programme's landing/registration;
// never an Account challenge, checkout, another programme or an unrelated tab.
async function closeBlockedEppAuthBrowser(browser, { market, environment, rootUrl, reason, recordedReason, humanRequired = false }) {
  if (!['mx','pe','co','cl'].includes(market) || !['S1','S2'].includes(environment)) throw Error('Invalid blocked EPP identity.');
  const root = new URL(rootUrl);
  const origin = environment === 'S2' ? 'https://stg2.shop.samsung.com' : 'https://stg.shop.samsung.com';
  if (root.origin !== origin || !new RegExp(`^/${market}/multistore/[a-z0-9_]+/[a-z0-9_]+/$`).test(root.pathname) || root.search || root.hash) {
    throw Error('Blocked EPP cleanup requires an exact staging programme root.');
  }
  const terminal = new Set(['CORPORATE_ACTIVATION_REQUIRED', 'VERIFICATION_CODE_REJECTED', 'COMMERCE_CONTENT_NOT_RENDERED', 'EPP_COMMERCE_NOT_RENDERED', 'VERIFICATION_CODE_GATE', 'ACCESS_GATE_VISIBLE']);
  if (humanRequired || !terminal.has(reason) || recordedReason !== reason || !browser?.isConnected()) return false;
  const endedProgrammeOnly = () => {
    const pages = browser.contexts().flatMap(context => context.pages()).filter(page => !page.isClosed());
    let programmePage = false;
    for (const page of pages) {
      const value = page.url();
      if (value === 'about:blank' || value === 'chrome-error://chromewebdata/' || value.startsWith('devtools://')) continue;
      let url; try { url = new URL(value); } catch { return false; }
      if (url.origin !== origin || url.search || url.hash || ![root.pathname, root.pathname + 'registration', root.pathname + 'multistore-register-success', '/getcookie.html'].includes(url.pathname)) return false;
      if (url.pathname.startsWith(root.pathname)) programmePage = true;
    }
    return programmePage;
  };
  if (!endedProgrammeOnly()) return false;
  const cdp = await browser.newBrowserCDPSession();
  // A newer human page can appear while CDP is attaching. Its current state,
  // not the older ended registration, decides whether closure is still safe.
  if (!endedProgrammeOnly()) { await cdp.detach?.(); return false; }
  try { await cdp.send('Browser.close'); }
  catch (error) { if (browser.isConnected()) throw error; }
  return true;
}
module.exports = { closeIdleAuthBrowser, closeBlockedEppAuthBrowser };
