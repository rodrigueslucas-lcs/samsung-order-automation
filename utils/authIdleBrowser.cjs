// Call only for an owned dedicated profile after its refresh has ended.
// A login challenge, activation form or unrelated tab must survive failure.
async function closeIdleAuthBrowser(browser, { market, environment, rootUrl, identityEntryUrl, profileDir, humanRequired = false }) {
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
  const mayClose=async()=>{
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
    return true;
  };
  if(!await mayClose())return false;
  await require('./authBrowserTermination.cjs').closeOwnedAuthBrowser(browser,{profileDir,canClose:mayClose});
  return true;
}
// An ended, recorded programme denial is different from an active human
// handoff. Close only the exact dedicated programme's landing/registration;
// never an Account challenge, checkout, another programme or an unrelated tab.
async function closeBlockedEppAuthBrowser(browser, { market, environment, rootUrl, reason, recordedReason, profileDir, humanRequired = false }) {
  if (!['mx','pe','co','cl'].includes(market) || !['S1','S2'].includes(environment)) throw Error('Invalid blocked EPP identity.');
  const root = new URL(rootUrl);
  const origin = environment === 'S2' ? 'https://stg2.shop.samsung.com' : 'https://stg.shop.samsung.com';
  if (root.origin !== origin || !new RegExp(`^/${market}/multistore/[a-z0-9_]+/[a-z0-9_]+/$`).test(root.pathname) || root.search || root.hash) {
    throw Error('Blocked EPP cleanup requires an exact staging programme root.');
  }
  const terminal = new Set(['PE_VIP_MEMBERSHIP_REQUIRED', 'CORPORATE_ACTIVATION_REQUIRED', 'VERIFICATION_CODE_REJECTED', 'COMMERCE_CONTENT_NOT_RENDERED', 'EPP_COMMERCE_NOT_RENDERED', 'VERIFICATION_CODE_GATE', 'ACCESS_GATE_VISIBLE']);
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
  await cdp.detach?.();
  await require('./authBrowserTermination.cjs').closeOwnedAuthBrowser(browser,{profileDir,canClose:endedProgrammeOnly});
  return true;
}
// This is an ended attempt, not a growing list of provider error strings.
// The persisted lifecycle state and exact auth-only routes decide closure.
async function closeEndedAuthBrowser(browser,{market,environment,rootUrl,profileDir,attemptState,humanRequired=false}={}) {
  if(attemptState!=='ENDED'||humanRequired||!browser?.isConnected())return false;
  if(!['mx','pe','co','cl'].includes(market)||!['S1','S2'].includes(environment))throw Error('Invalid ended auth identity.');
  const origin=environment==='S2'?'https://stg2.shop.samsung.com':'https://stg.shop.samsung.com';
  const root=new URL(rootUrl||`/${market}/`,origin);
  if(root.origin!==origin||!root.pathname.startsWith('/'+market+'/')||root.search||root.hash)throw Error('Ended auth cleanup requires exact staging root.');
  const routes=new Set(['/getcookie.html',`/${market}/`,root.pathname,root.pathname+'registration',root.pathname+'auth/multistore',root.pathname+'multistore-register-success']);
  const allowed=()=>{
    const pages=browser.contexts().flatMap(c=>c.pages()).filter(p=>!p.isClosed());
    return pages.length>0&&pages.every(p=>{const value=p.url();if(value==='about:blank'||value==='chrome-error://chromewebdata/'||value.startsWith('devtools://'))return true;
      try{const u=new URL(value);const callback=[`/${market}/login/returnURL`,'/login/returnURL',`/${market}/login/authorize`].includes(u.pathname);return u.origin===origin&&(routes.has(u.pathname)||callback)&&(callback||!u.search)&&!u.hash;}catch{return false;}});
  };
  if(!allowed())return false;
  await require('./authBrowserTermination.cjs').closeOwnedAuthBrowser(browser,{profileDir,canClose:allowed});
  return true;
}
async function hasVisibleAuthHumanGate(page) {
  if(await page.locator('iframe[title="reCAPTCHA" i]:not(.grecaptcha-badge iframe):not([src*="size=invisible"]), iframe[src*="bframe"], iframe[title*="challenge" i], iframe[title*="desaf" i]').filter({visible:true}).count())return true;
  return page.getByText(/Two-step verification|Verification code|c[oó]digo de verificaci[oó]n|Verificaci[oó]n en dos pasos/i).first().isVisible();
}
async function closeUnprovenPasswordAuthBrowser(browser,{market,environment,rootUrl,profileDir,attemptState,passwordAttempted,reason,humanRequired=false}={}, {close=require('./authBrowserTermination.cjs').closeOwnedAuthBrowser}={}) {
  if(attemptState!=='ENDED'||passwordAttempted!==true||reason!=='AUTH_PASSWORD_OUTCOME_UNPROVEN'||humanRequired||!browser?.isConnected())return false;
  if(!['mx','pe','co','cl'].includes(market)||!['S1','S2'].includes(environment))throw Error('Invalid ended password identity.');
  const origin=environment==='S2'?'https://stg2.shop.samsung.com':'https://stg.shop.samsung.com',root=new URL(rootUrl);
  if(root.origin!==origin||!root.pathname.startsWith('/'+market+'/multistore/')||root.search||root.hash)throw Error('Ended password cleanup requires exact EPP root.');
  const initial=new Map(browser.contexts().flatMap(context=>context.pages()).filter(page=>!page.isClosed()).map(page=>[page,page.url()]));
  const allowed=async()=>{
    const pages=browser.contexts().flatMap(context=>context.pages()).filter(page=>!page.isClosed());let passwordPage=false;
    if(!pages.length||pages.length!==initial.size||pages.some(page=>initial.get(page)!==page.url()))return false;
    for(const page of pages){
      if(page.url()==='about:blank')continue;
      const url=new URL(page.url());
      if(url.origin===origin&&['/getcookie.html',root.pathname].includes(url.pathname)&&!url.search&&!url.hash)continue;
      if(url.origin!=='https://account.samsung.com'||url.pathname!=='/iam/sign-in/password')return false;
      if(!await page.locator('input[type="password"], #iptLgnPlnPD').filter({visible:true}).first().isVisible())return false;
      if(await hasVisibleAuthHumanGate(page))return false;
      passwordPage=true;
    }
    return passwordPage;
  };
  if(!await allowed())return false;
  await close(browser,{profileDir,canClose:allowed});return true;
}
module.exports = { closeIdleAuthBrowser, closeBlockedEppAuthBrowser, closeEndedAuthBrowser, closeUnprovenPasswordAuthBrowser, hasVisibleAuthHumanGate };
