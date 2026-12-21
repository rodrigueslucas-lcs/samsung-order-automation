const {installEppOverlayDismissal,dismissEppNotificationTutorial}=require('../utils/eppStorefrontOverlays.cjs');
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { chromium } = require("@playwright/test");
const { getEppConfig } = require("../config/markets/epp");
const { getEppSessionPaths, getPrimaryEppCredentials, persistVerifiedEppSession, captureEppPageState, acquireEppLease, eppLoginResumeOptions } = require("../utils/eppSession.cjs");
const { verifyEppSnapshot, recoverEppParkingReturn, prepareEppIdentityEntry } = require("../utils/eppSessionVerification.cjs");
const { connectAuthBrowser } = require("../utils/authDedicatedBrowser.cjs");
const { prepareAuthBrowserWindow } = require("../utils/authBrowserWindow.cjs");
const { authProfileControl, openAuthProfile } = require("../utils/authStorefrontReady.cjs");
const { completeAccountLogin, discardRejectedAccountPages, closeRejectedAccountWindow } = require("../utils/authAccountLogin.cjs");
const { writeJsonAtomically } = require("../utils/atomicJson");
const { proveEppAccess: observe, findEppVerifiedContinue, eppAccountLoginAction, configuredEppAuthEntry } = require("../utils/eppAccessState.cjs");
const { installEppNavigationGuard } = require('../utils/eppNavigationGuard.cjs');
function assertEppPasswordOutcome(handoff,passwordVisible,{humanRequired=false}={}) {
  if(handoff.passwordAttempted===true&&passwordVisible&&humanRequired)throw Object.assign(new Error('The existing password attempt is awaiting visible CAPTCHA/MFA; keep this human handoff.'),{code:'AUTH_HUMAN_REQUIRED',eppReason:'EPP_HUMAN_PENDING',exitCode:79});
  if(handoff.passwordAttempted===true&&passwordVisible)throw Object.assign(new Error('Previous password submission outcome is unproven; end this attempt without repeating credentials.'),{code:'AUTH_PASSWORD_OUTCOME_UNPROVEN',eppReason:'AUTH_PASSWORD_OUTCOME_UNPROVEN',exitCode:1});
}
function isProvenEppRenderBlock(error) {
  return error?.eppStage==='PROGRAM_PROOF'&&error.eppReason==='COMMERCE_CONTENT_NOT_RENDERED';
}
function freshEppAccountPage(context) {
  const pages=context.pages().filter(page=>{try{return !page.isClosed()&&new URL(page.url()).origin==='https://account.samsung.com';}catch{return false;}});
  if(pages.length>1)throw Object.assign(new Error('Multiple Account handoffs require review; no credentials repeated.'),{eppReason:'MULTIPLE_ACCOUNT_HANDOFFS',exitCode:1});
  return pages[0]||null;
}
async function navigateFreshEppProgrammeEntry(page,config,{retainedAccount=true,onFreshAccount=()=>{}}={}) {
  const origin=config.environment==='S2'?'https://stg2.shop.samsung.com':config.environment==='S1'?'https://stg.shop.samsung.com':null;
  if(!origin||config.rootUrl.origin!==origin||!config.rootUrl.pathname.startsWith('/'+config.market.toLowerCase()+'/multistore/')||config.rootUrl.username||config.rootUrl.password)throw Error('Invalid staging EPP entry.');
  try{await page.goto(config.rootUrl.href,{waitUntil:'commit',timeout:60000});}
  catch(error){if(error.name!=='TimeoutError'||retainedAccount||!freshEppAccountPage(page.context()))throw error;}
  const account=!retainedAccount&&freshEppAccountPage(page.context());
  if(account){onFreshAccount();return account;}
  return page;
}

async function completeEppAccountLogin(page, {
  handoff = {}, startedNewAccountFlow = false, restrictedToExistingFlow = false, ...options
}, { complete = completeAccountLogin } = {}) {
  if (restrictedToExistingFlow && typeof handoff.passwordAttempted !== 'boolean') {
    throw Object.assign(new Error('Retained EPP credential outcome is unknown; no replay.'), { exitCode: 79, eppReason: 'HANDOFF_STATE_UNKNOWN' });
  }
  // Restricting the CLI to an existing Account attempt does not imply its ID
  // was submitted. The audited phase owns which credential action is allowed.
  return complete(page, { ...options, passwordAlreadySubmitted: handoff.passwordAttempted === true,
    ...eppLoginResumeOptions(handoff, startedNewAccountFlow) });
}

async function prepareConfiguredEppIdentity(page,config,{resumeOnly=false,accountNavigationObserved=false,passwordAttempted=false}={}, {prepare=prepareEppIdentityEntry,control=authProfileControl,profile=openAuthProfile}={}) {
  if(resumeOnly||accountNavigationObserved||passwordAttempted||!config.identityEntryUrl)return null;
  const target=new URL(config.identityEntryUrl),root=new URL(config.rootUrl);
  if(target.origin!==root.origin||target.pathname!==`/${config.market.toLowerCase()}/`||target.search||target.hash||target.username||target.password)throw Error('Identity fallback must be the configured staging market home.');
  await prepare(page,config);
  await control(page).waitFor({state:'visible',timeout:30000});
  return profile(page,{market:config.market.toLowerCase(),prepareWindow:async()=>{}});
}

async function closeRecordedEppProviderDenial(browser,{reason,recordedReason,humanRequired=false,profileDir}={}, {close=closeRejectedAccountWindow}={}) {
  if(reason!=='SAMSUNG_ACCOUNT_SECURITY_BLOCKED'||recordedReason!==reason||humanRequired||!browser)return false;
  const denied=browser.contexts().flatMap(c=>c.pages()).find(p=>{try{const u=new URL(p.url());return u.origin==='https://account.samsung.com'&&/^\/iam\/blocked(?:\/|$)/i.test(u.pathname);}catch{return false;}});
  return denied?close(denied,{includeSecurityBlocked:true,profileDir}):false;
}

async function closeUnattachedEndedEppBrowser(config,files,{stage,humanRequired,handoff}={}, {
  capture=require('../utils/authBrowserLifecycle.cjs').captureAuthBrowser,
}={}) {
  if(stage!=='CONNECT_BROWSER'||humanRequired||handoff?.attemptState!=='ENDED'||
      handoff.endedStage!=='CONNECT_BROWSER')return false;
  // A native Chrome can be launched before connectAuthBrowser throws. There
  // is then no assigned browser handle for the normal finally branch to close.
  // Reattach only to this exact existing profile; never launch or renew it.
  const owned=await capture({market:config.market.toLowerCase(),environment:config.environment,
    slot:config.authSlot||'primary'},{profilesRoot:path.dirname(files.profile)});
  if(!owned)return false;
  try{return await owned.closeEnded({rootUrl:config.rootUrl.href,attemptState:'ENDED',humanRequired:false});}
  finally{await owned.dispose();}
}

function isEppPage(page, config) {
  try { const url = new URL(page.url()); return !page.isClosed() && url.origin === config.rootUrl.origin && url.pathname.startsWith(config.rootUrl.pathname); }
  catch { return false; }
}

async function needsEppBootstrap(page,config) {
  if(!isEppPage(page,config))return true;
  // A retained blank document is not a rendered programme. Recover staging
  // setup once; a rendered page (including an external gate) stays in place.
  try{return !(await page.locator('body').innerText({timeout:3000})).trim();}
  catch{return false;}
}

async function prepareEppCookie(page,config,{onSetupCommit}={}){
  const target=new URL('/getcookie.html',config.rootUrl);
  const ready=page.getByText(/You can access pages now/i).filter({visible:true}).first();
  const alreadyReady=async()=>{try{const u=new URL(page.url());return u.origin===target.origin&&u.pathname===target.pathname&&await ready.isVisible();}catch{return false;}};
  if(!(await alreadyReady())){
    try{await page.goto(target.href,{waitUntil:'commit',timeout:60000});}
    catch(error){if(!(await alreadyReady()))throw error;}
    // A docked frontend can appear after the initial about:blank window check.
    if(onSetupCommit)await onSetupCommit(page);
  }
  await ready.waitFor({timeout:15000});
}

async function recoverActivatedEppLanding(page,config){
  if(!isEppPage(page,config))return false;
  const url=new URL(page.url());
  if(url.pathname!==config.rootUrl.pathname+'multistore-register-success')return false;
  const confirmation=await findEppVerifiedContinue(page);
  if(confirmation)return false;
  // This is the observed completed activation landing, not a rejected gate.
  // Resume the same programme after staging setup; do not replay activation.
  await prepareEppCookie(page,config);
  await page.goto(config.rootUrl.href,{waitUntil:'commit',timeout:60000});
  return true;
}

function canContinueApprovedProgrammeGate(config, error) {
  return ['SERVER_AUTH_REJECTED', 'SERVER_IDENTITY_NOT_PROVEN'].includes(error.eppReason) ||
    (['CORPORATE_ACTIVATION_REQUIRED', 'ACCESS_GATE_VISIBLE'].includes(error.eppReason) && config.accessMode === 'verification-code' && Boolean(config.verificationCode));
}

async function reuseNativeEppSession(config,{capture=require('../utils/authBrowserLifecycle.cjs').captureAuthBrowser,verify=verifyEppSnapshot,persist=persistVerifiedEppSession,credentials=getPrimaryEppCredentials}={}) {
  const files=getEppSessionPaths(config);
  const owned=await capture({market:config.market.toLowerCase(),environment:config.environment,slot:config.authSlot||'primary'},{profilesRoot:path.dirname(files.profile)});
  if(!owned)return false;
  try{
    const snapshot=await owned.readEppSnapshot(config.rootUrl.href);
    if(!snapshot)return false;
    const verified=await verify(config,snapshot,{expectedEmail:credentials(config).email,timeout:60000});
    persist(config,verified);
    await owned.closeVerified();
    return true;
  }finally{await owned.dispose();}
}

function assertEppAuthContinuation(page, guard) {
  const blocked = guard?.lastBlocked();
  if (blocked) throw Object.assign(new Error('EPP navigation denied; no login retry.'), {exitCode:78,eppReason:blocked.reason});
  const url = new URL(page.url());
  if(url.origin==='https://account.samsung.com'&&/^\/iam\/error(?:\/|$)/i.test(url.pathname))throw Object.assign(new Error('AUTHORIZATION_EXPIRED'),{code:'AUTH_PROVIDER_ERROR',exitCode:1});
  if (url.hostname === 'account.samsung.com' && /^\/iam\/blocked(?:\/|$)/i.test(url.pathname)) {
    throw Object.assign(new Error('Samsung Account security denied this authorization; operator review required.'), {exitCode:78,eppReason:'SAMSUNG_ACCOUNT_SECURITY_BLOCKED'});
  }
}

function readHandoff(files) {
  if (!fs.existsSync(files.handoff)) return {};
  try { return JSON.parse(fs.readFileSync(files.handoff, "utf8")); }
  catch { throw Object.assign(new Error("EPP handoff ownership/state requires manual review."), { exitCode: 79, eppReason: "HANDOFF_STATE_UNKNOWN" }); }
}

function manualProgrammeRevalidation(config, args = [], env = process.env) {
  return args.includes('--revalidate-observed-program') && env.EPP_AUTH_MAINTENANCE !== '1' &&
    config.market === 'CO' && config.environment === 'S2' && config.authSlot === 'primary' &&
    config.program === 'co_epp_agre' && config.rootUrl.href === 'https://stg2.shop.samsung.com/co/multistore/co_epp_agre/co_epp_agre/' &&
    config.programPolicy?.knownStatus === 'BLOCKED_CALLBACK_TO_PRODUCTION';
}

function manualVipGate(config, page, state, env = process.env) {
  if (config.market !== 'PE' || config.environment !== 'S2' || config.authSlot !== 'primary' ||
      config.program !== 'pe_membership_vip' || config.verificationCode ||
      env.EPP_AUTH_MAINTENANCE === '1' || env.EPP_AUTH_RESUME_ONLY === '1' || env.CI || env.JENKINS_URL ||
      state.status !== 'CODE_REQUIRED' || state.reason !== 'VERIFICATION_CODE_GATE' ||
      config.rootUrl.href !== 'https://stg2.shop.samsung.com/pe/multistore/pe_membership_vip/pe_membership_vip/' ||
      !isEppPage(page, config)) return false;
  const path = new URL(page.url()).pathname.slice(config.rootUrl.pathname.length);
  return /^(?:auth\/multistore|registration)\/?$/.test(path);
}

async function prepareVipEmail(field, expected) {
  if (!(await field.isVisible())) return;
  const current = (await field.inputValue()).trim().toLowerCase();
  const matches = value => value === expected.trim().toLowerCase();
  if (current && matches(current)) return;
  if (!current && await field.isEditable()) {
    await field.fill(expected, { timeout: 10000 });
    if (matches((await field.inputValue()).trim().toLowerCase())) return;
  }
  throw Object.assign(new Error('VIP identity cannot be verified.'), { exitCode: 78, eppReason: 'EPP_IDENTITY_REQUIRED' });
}

async function refresh(market, environment) {
  const config = getEppConfig(market, { ...process.env, ENVIRONMENT: environment, [`${String(market).toUpperCase()}_QST_ENVIRONMENT`]:environment });
  if(config.programPolicy?.allowAutomaticRetry===false&&(process.env.EPP_AUTH_MAINTENANCE==='1'||config.programPolicy.knownStatus!=='AUTHENTICATED_STOREFRONT_ENTITLEMENT_UNKNOWN')&&!manualProgrammeRevalidation(config,process.argv.slice(4)))throw Object.assign(new Error('Programme is excluded from automatic login; independent investigation required.'),{exitCode:78,eppReason:config.programPolicy.knownStatus});
  const resumeOnly = process.env.EPP_AUTH_RESUME_ONLY === '1';
  const interactiveTimeout = Number(process.env.EPP_AUTH_INTERACTIVE_TIMEOUT_MS || 600000);
  if (!Number.isFinite(interactiveTimeout) || interactiveTimeout < 1000 || interactiveTimeout > 600000) throw new Error('Invalid EPP interactive timeout.');
  const files = getEppSessionPaths(config);
  const credentials = getPrimaryEppCredentials(config);
  const lease = acquireEppLease(config);
  fs.mkdirSync(files.directory, { recursive: true });
  let browser, guard, success = false, humanRequired = false, endedReason, startedNewAccountFlow = false, stage = "CONNECT_BROWSER";
  const report = message => console.log(`[auth:epp] ${config.market} ${config.environment} ${config.authSlot === 'second' ? 'SECOND' : 'FIRST'} · ${message}`);
  try {
    // The operator may have renewed the owned native profile after the export.
    // Capture and independently verify that state before consulting a stale file.
    let nativeInvalid=false;
    try{
      if(await reuseNativeEppSession(config)){report('READY · current owned programme browser verified and captured; no login');return;}
    }catch(error){
      if(!canContinueApprovedProgrammeGate(config,error))throw error;
      nativeInvalid=true;
    }
    if(fs.existsSync(files.metadata)&&!nativeInvalid){
      try{
        const verified=await verifyEppSnapshot(config,require('../utils/eppSession.cjs').loadEppSession(config),{expectedEmail:credentials.email,timeout:60000});
        persistVerifiedEppSession(config,verified);report('READY · current programme session reused; no login window');return;
      }catch(error){
        if(!canContinueApprovedProgrammeGate(config,error))throw error;
      }
    }
    report("START · isolated EPP profile; no Base Store state imported");
    browser = await connectAuthBrowser({ chromium, profileDir: files.profile, market: config.market.toLowerCase(), environment: config.environment,slot:config.authSlot||'primary' }, {
      log: () => {},
      launch: () => {
        if (resumeOnly) throw Object.assign(new Error('Retained EPP browser is unavailable; no login restart.'), { exitCode: 79, eppReason: 'EPP_HANDOFF_BROWSER_MISSING' });
        const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe", path.join(process.env.LOCALAPPDATA || "", "Google/Chrome/Application/chrome.exe")].find(file => fs.existsSync(file));
        if (!chrome) throw new Error("Chrome executable is unavailable.");
        const child = spawn(chrome, [`--user-data-dir=${files.profile}`, "--remote-debugging-port=0", "--disable-background-mode", "--start-maximized", "--no-first-run", "--no-default-browser-check", "--hide-crash-restore-bubble", "--new-window", "about:blank"], { detached: true, stdio: "ignore", windowsHide: true });
        return new Promise(resolve=>{
          child.once('spawn',()=>{child.unref();resolve({status:0});});
          child.once('error',()=>resolve({status:1}));
        });
      },
    });
    const context = browser.contexts()[0];
    let callbackStatus=null;
    context.on('response',response=>{
      if(config.programPolicy.callbackBehavior!=='BROKEN_400_RECOVER_CANONICAL'||response.status()!==400)return;
      const url=new URL(response.url());
      if(url.origin===config.rootUrl.origin&&/^\/login\/returnURL\/?$/i.test(url.pathname))callbackStatus='BROKEN_400';
    });
    guard = await installEppNavigationGuard(context,config);
    await discardRejectedAccountPages(context);
    let page = context.pages().find(candidate => { try { return new URL(candidate.url()).hostname === "account.samsung.com"; } catch { return false; } });
    if (!page) {
      const recordFreshAccount=()=>{
        if(resumeOnly||startedNewAccountFlow)return;
        const prior=readHandoff(files);
        writeJsonAtomically(files.handoff,{...(prior.corporateLinkRequestedAt?{corporateLinkRequestedAt:prior.corporateLinkRequestedAt}:{}),emailPhase:'NONE',passwordAttempted:false});
        startedNewAccountFlow=true;
        report('new automatic Account entry observed; starting its own credential audit');
      };
      stage = "STAGING_BOOTSTRAP";
      page = context.pages().find(candidate => isEppPage(candidate, config)) || context.pages()[0] || await context.newPage();
      await guard.protectPage(page);
      await installEppOverlayDismissal(page,config);
      await prepareAuthBrowserWindow(page);
      // Resume an owned registration/verification dialog in place. Navigation
      // would discard its successful code confirmation and could repeat work.
      if (await needsEppBootstrap(page, config)) {
        await prepareEppCookie(page,config,{onSetupCommit:prepareAuthBrowserWindow});
        page=await navigateFreshEppProgrammeEntry(page,config,{retainedAccount:false,onFreshAccount:recordFreshAccount});
      } else if (new URL(page.url()).pathname !== config.rootUrl.pathname && !/\/auth\/multistore\/?$|\/registration\/?$/.test(new URL(page.url()).pathname)) {
        // Auth is proven on the EPP home, independently of a particular SKU.
        // Resume verification dialogs in place; never lose their positive result.
        page=await navigateFreshEppProgrammeEntry(page,config,{retainedAccount:false,onFreshAccount:recordFreshAccount});
      } else if (config.accessMode === "corporate-email-link" && readHandoff(files).corporateLinkRequestedAt) {
        page=await navigateFreshEppProgrammeEntry(page,config,{retainedAccount:false,onFreshAccount:recordFreshAccount});
      }
      let automaticAccount=freshEppAccountPage(context);
      if(automaticAccount){recordFreshAccount();page=automaticAccount;}
      if(!automaticAccount){
      const login = eppAccountLoginAction(page);
      const entryWait=config.identityEntryUrl?15000:60000;
      await Promise.any([login.waitFor({ timeout: entryWait }), page.locator('input[type="email"]:visible').first().waitFor({ timeout: entryWait }), page.getByRole("textbox", { name: /c[oó]digo|verification/i }).first().waitFor({ timeout: entryWait }), authProfileControl(page).waitFor({ state: "visible", timeout: entryWait }),page.waitForURL(url=>url.origin==='https://account.samsung.com',{waitUntil:'commit',timeout:entryWait})]).catch(() => {});
      automaticAccount=freshEppAccountPage(context);
      if(automaticAccount){recordFreshAccount();page=automaticAccount;}
      if(!automaticAccount){
      const officialEntry=configuredEppAuthEntry(config,{url:page.url(),loginVisible:await login.isVisible(),profileVisible:await authProfileControl(page).isVisible(),emailVisible:await page.locator('input[type="email"]:visible').first().isVisible(),codeVisible:await page.getByRole('textbox',{name:/c[oó]digo|verification/i}).or(page.getByPlaceholder(/c[oó]digo|verification/i)).first().isVisible(),pendingVerification:Boolean(await findEppVerifiedContinue(page))});
      if(officialEntry){
        report('opening the configured programme auth entry once; homepage has no login action');
        await page.goto(officialEntry.href,{waitUntil:'commit',timeout:60000});
        assertEppAuthContinuation(page,guard);
        await login.waitFor({state:'visible',timeout:30000});
      }
      let loginAction = await login.isVisible() ? login : null;
      if (!loginAction && await authProfileControl(page).isVisible()) {
        const profile = await openAuthProfile(page, { market: config.market.toLowerCase(), prepareWindow: async () => {} });
        if (profile.state === "signed-out") loginAction = profile.login;
      }
      if(!loginAction&&config.identityEntryUrl){
        // Observed common Samsung identity entry, inside this isolated EPP
        // profile. No Base Store state is imported or accepted as EPP proof.
        stage='SAMSUNG_IDENTITY_ENTRY';
        await prepareEppIdentityEntry(page,config);
        await authProfileControl(page).waitFor({state:'visible',timeout:30000});
        const identity=await openAuthProfile(page,{market:config.market.toLowerCase(),prepareWindow:async()=>{}});
        if(identity.state==='signed-out')loginAction=identity.login;
        else if(identity.state==='authenticated')await page.goto(config.rootUrl.href,{waitUntil:'commit',timeout:30000});
        else throw Object.assign(new Error('Samsung identity entry is not ready; no blind authorization.'),{exitCode:1,eppReason:'EPP_IDENTITY_ENTRY_NOT_READY'});
      }
      if (loginAction) {
        if (resumeOnly) throw Object.assign(new Error('Retained EPP login is not in progress; no new authorization.'), { exitCode: 1, eppReason: 'EPP_HANDOFF_NOT_READY' });
        stage = "EPP_LOGIN_ACTION";
        report("opening the official EPP Samsung Account action once");
        await page.waitForFunction(() => typeof window.samsung?.account?.signIn === "function", null, { timeout: 30000 });
        // A new login action from the signed-out EPP page is a new handoff.
        // Preserve corporate activation bookkeeping, never a prior login's
        // email/password progress. Existing Account pages retain their audit.
        const prior = readHandoff(files);
        writeJsonAtomically(files.handoff, { ...(prior.corporateLinkRequestedAt ? { corporateLinkRequestedAt: prior.corporateLinkRequestedAt } : {}), emailPhase: 'NONE', passwordAttempted: false });
        startedNewAccountFlow = true;
        let accountNavigationObserved=false;
        const observeAccount=request=>{try{if(request.isNavigationRequest()&&new URL(request.url()).origin==='https://account.samsung.com')accountNavigationObserved=true;}catch{}};
        context.on('request',observeAccount);
        try {
        await loginAction.click();
        const deadline = Date.now() + 60000;
        while (Date.now() < deadline) {
          const account = context.pages().find(candidate => { try { return new URL(candidate.url()).hostname === "account.samsung.com"; } catch { return false; } });
          if (account) { page = account; break; }
          await page.waitForTimeout(250);
        }
        if(!accountNavigationObserved&&!context.pages().some(p=>{try{return new URL(p.url()).origin==='https://account.samsung.com';}catch{return false;}})) {
          assertEppAuthContinuation(page,guard);
          const identity=await prepareConfiguredEppIdentity(page,config,{resumeOnly,accountNavigationObserved,passwordAttempted:readHandoff(files).passwordAttempted===true});
          if(identity?.state==='signed-out') {
            report('programme action did not open Account; using the configured official identity entry once');
            await identity.login.click();
            const fallbackDeadline=Date.now()+60000;
            while(Date.now()<fallbackDeadline){assertEppAuthContinuation(page,guard);const candidate=context.pages().find(p=>{try{return new URL(p.url()).origin==='https://account.samsung.com';}catch{return false;}});if(candidate){page=candidate;break;}await page.waitForTimeout(250);}
          } else if(identity?.state==='authenticated') await page.goto(config.rootUrl.href,{waitUntil:'commit',timeout:60000});
        }
        } finally {context.off('request',observeAccount);}
      }
      }
      }
    }
    if (new URL(page.url()).hostname === "account.samsung.com") {
      stage = "SAMSUNG_ACCOUNT";
      const handoff = readHandoff(files);
      if (resumeOnly && config.authSlot !== 'second' && typeof handoff.passwordAttempted !== 'boolean') throw Object.assign(new Error('Retained EPP credential outcome is unknown; no replay.'),{exitCode:79,eppReason:'HANDOFF_STATE_UNKNOWN'});
      const passwordVisible=await page.locator('input[type="password"]:visible').count()>0;
      const humanGate=handoff.passwordAttempted===true&&passwordVisible&&await require('../utils/authIdleBrowser.cjs').hasVisibleAuthHumanGate(page);
      assertEppPasswordOutcome(handoff,passwordVisible,{humanRequired:humanGate});
      await prepareAuthBrowserWindow(page);
      report("Samsung Account opened; human CAPTCHA/MFA only");
      assertEppAuthContinuation(page,guard);
      if (config.authSlot === 'second') {
        await require('../utils/authAccountQr.cjs').openSecondAccountQr(page, { slot: 'second', log: report });
        report('HUMAN_REQUIRED · scan with the SECOND identity; FIRST credentials are never entered');
        const deadline = Date.now() + interactiveTimeout;
        while (new URL(page.url()).hostname === 'account.samsung.com' && Date.now() < deadline) {
          assertEppAuthContinuation(page, guard);
          if (new URL(page.url()).pathname === '/iam/sign-in/status/terms') {
            await completeAccountLogin(page, { market: config.market.toLowerCase(), hostname: config.rootUrl.hostname, passwordAlreadySubmitted: true, resumeOnly: true, credentials: {}, timeout: Math.max(1000, deadline - Date.now()), log: report });
          } else await page.waitForTimeout(500);
        }
        if (new URL(page.url()).hostname === 'account.samsung.com') throw Object.assign(new Error('EPP SECOND needs human verification.'), {exitCode:79,eppReason:'EPP_SECOND_HUMAN_REQUIRED'});
      } else {
      try { await completeEppAccountLogin(page, { market: config.market.toLowerCase(), hostname: config.rootUrl.hostname, credentials,
        timeout: interactiveTimeout, handoff, startedNewAccountFlow, restrictedToExistingFlow: !startedNewAccountFlow,
        pause: async ms => { assertEppAuthContinuation(page,guard); await new Promise(resolve=>setTimeout(resolve,ms)); },
        log: message => {
          if (message.startsWith("AUTH_HANDOFF_AUDIT ")) {
            try { writeJsonAtomically(files.handoff, { ...readHandoff(files), ...JSON.parse(message.slice("AUTH_HANDOFF_AUDIT ".length)) }); } catch {}
          } else report(message.replace(/^\[auth:login:[^\]]+\]\s*/, ""));
        } }); } catch(error) {
          if(!(await recoverEppParkingReturn(page,config)))throw error;
          report('staging parking callback recovered once; Account submit was not repeated');
        }
      }
    }
    stage = "EPP_ACCESS";
    page = context.pages().find(candidate => isEppPage(candidate, config)) || context.pages().find(candidate => { try { return new URL(candidate.url()).origin === config.rootUrl.origin; } catch { return false; } }) || page;
    if (!isEppPage(page, config)) await page.goto(config.rootUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
    if(await recoverActivatedEppLanding(page,config))report('completed activation landing returned to canonical programme; no registration replay');
    if(callbackStatus)report('callback BROKEN_400 · canonical programme recovery once; login is not repeated');
    const email = page.locator('input[type="email"]:visible').first();
    const code = page.getByRole("textbox", { name: /verification|access code|c[oó]digo|clave de acceso/i }).or(page.getByPlaceholder(/verification|access code|c[oó]digo|clave de acceso/i)).filter({ visible: true }).first();
    let deadline = Date.now() + 60000;
    let state, codeSubmitted = false, confirmationAttempted = false, prompted = false;
    do {
      if (codeSubmitted && await recoverActivatedEppLanding(page, config)) report('approved code completed activation; verifying canonical programme');
      await installEppOverlayDismissal(page,config);
      const gate = await observe(page, config);
      if (gate.reason === 'VERIFICATION_CODE_REJECTED') throw Object.assign(new Error('Configured EPP code rejected; no repeat submit.'), { exitCode: 78, eppReason: gate.reason });
      const confirmation = confirmationAttempted ? null : await findEppVerifiedContinue(page);
      if (confirmation) {
        confirmationAttempted = true;
        codeSubmitted = true;
        report("EPP code accepted; continuing the verified-account dialog once");
        await confirmation.click();
      }
      await dismissEppNotificationTutorial(page,config);
      state = await observe(page, config);
      if (state.status === "READY") break;
      if (state.reason === "CORPORATE_ACTIVATION_REQUIRED") {
        report('Programme gate audit ' + JSON.stringify({ accessMode: config.accessMode,
          corporateEmailVisible: await email.isVisible(), verificationCodeVisible: await code.isVisible(),
          verificationCodeConfigured: Boolean(config.verificationCode) }));
        if(!config.programPolicy.legacy)throw Object.assign(new Error('Selected programme needs external entitlement; registration is not repeated.'),{exitCode:78,eppReason:'CORPORATE_ACTIVATION_REQUIRED'});
        if (process.env.EPP_AUTH_MAINTENANCE === '1') throw Object.assign(new Error('EPP maintenance cannot request corporate activation.'), {exitCode:78,eppReason:'CORPORATE_ACTIVATION_REQUIRED'});
        await email.fill(credentials.email);
        const handoff = readHandoff(files);
        if (!handoff.corporateLinkRequestedAt) {
          // One explicit activation request to the authorized FIRST mailbox.
          // An ambiguous request is never repeated automatically.
          writeJsonAtomically(files.handoff, { ...handoff, corporateLinkRequestedAt: new Date().toISOString() });
          await page.getByRole("button", { name: /^Continuar$/i }).filter({ visible: true }).first().click();
          report("corporate activation submitted once; delivery and membership still require proof");
        }
        throw Object.assign(new Error("Corporate EPP activation requires the approved email link; email prepared, no repeated link request."), { exitCode: 79, eppReason: "CORPORATE_ACTIVATION_REQUIRED" });
      }
      const vip = !codeSubmitted && manualVipGate(config, page, state);
      const programmeCode = vip ? process.env.PE_S2_VIP_ACCESS_CODE : config.verificationCode;
      if (vip && !programmeCode && !prompted && await code.isVisible()) {
        prompted = true;
        report('HUMAN_REQUIRED · enter the approved VIP access code directly in the programme window');
        deadline = Date.now() + interactiveTimeout;
      }
      if (!codeSubmitted && programmeCode && await code.isVisible()) {
        codeSubmitted = true;
        // The approved code gate also requires the configured member email.
        // This is distinct from requesting an email-only corporate activation.
        if (vip) {
          report('VIP registration gate visible; checking member identity');
          await prepareVipEmail(email, credentials.email);
        } else if (await email.isVisible()) await email.fill(credentials.email);
        if (vip && (!manualVipGate(config, page, state) || await code.inputValue())) {
          throw Object.assign(new Error('Programme gate changed; no automatic submit.'), { exitCode: 78, eppReason: 'VERIFICATION_CODE_GATE' });
        }
        if (vip) report('VIP member field checked; preparing verification');
        await code.fill(programmeCode);
        const submit = page.getByRole("button", { name: /^Continuar$|^Continue$|^Validar$/i }).filter({ visible: true }).first();
        if (vip) {
          await code.blur();
          const inspectForm = () => code.evaluate(input => {
            const form = input.closest('form') || document;
            return {
              valid: input.validity?.valid === true, invalid: input.getAttribute('aria-invalid') === 'true',
              requiredMissing: form.querySelectorAll('input:required:invalid').length,
              minLength: input.minLength, maxLength: input.maxLength,
              unchecked: form.querySelectorAll('input[type="checkbox"]:not(:checked)').length,
              empty: Array.from(form.querySelectorAll('input')).filter(el =>
                el.offsetWidth && ['text','email','tel','password'].includes(el.type) && !el.value).map(el => el.type),
              buttons: Array.from(form.querySelectorAll('button')).filter(b => b.offsetWidth).map(b => ({
                disabled:b.disabled, type:b.type, action:/^(Continuar|Continue|Validar)$/i.test(b.innerText.trim())
              })),
            };
          });
          report('VIP verification entered; checking submit readiness ' + JSON.stringify(await inspectForm()));
          try { await submit.click({trial:true,timeout:5000}); }
          catch (error) {
            if (error.name === 'TimeoutError' && await submit.isVisible() && await submit.isDisabled() &&
                manualVipGate(config,page,await observe(page,config))) {
              report('HUMAN_REQUIRED · VIP action disabled, review programme requirements in the open window ' + JSON.stringify(await inspectForm()));
              deadline = Date.now() + interactiveTimeout;
              continue;
            }
            report('VIP form not submitted ' + JSON.stringify(await inspectForm()));
            throw error;
          }
          if (!manualVipGate(config,page,await observe(page,config))) {
            throw Object.assign(new Error('VIP registration changed before submit.'), { exitCode: 78, eppReason: 'VERIFICATION_CODE_GATE' });
          }
          report('VIP verification ready; submitting once');
          await submit.click({timeout:10000});
          report('VIP submit clicked; awaiting programme response');
        } else if (await submit.isVisible()) await submit.click();
        else await code.press("Enter");
      }
      await page.waitForTimeout(500);
    } while (Date.now() < deadline);
    if (state.status !== "READY") throw Object.assign(new Error(`EPP access not proven: ${state.reason}.`), { exitCode: state.reason === "VERIFICATION_CODE_GATE" ? 78 : 1, eppReason: state.reason });
    await installEppOverlayDismissal(page,config);
    if(state.reason!=='AUTHENTICATED_EPP_HOMEPAGE'){
      const identity = await openAuthProfile(page, { market: config.market.toLowerCase(), prepareWindow: async () => {} });
      if (identity.state !== "authenticated") throw Object.assign(new Error("EPP registered identity was not proven."), { exitCode: 1, eppReason: "EPP_IDENTITY_REQUIRED" });
    }
    stage = "INDEPENDENT_VERIFY";
    report("EPP storefront observed; independently verifying identity, programme access and UI");
    const captured = await captureEppPageState(context,page,config);
    const verified = await verifyEppSnapshot(config, captured, { expectedEmail: credentials.email });
    if(callbackStatus)verified.proof.callbackStatus=callbackStatus;
    stage = "EXPORT";
    persistVerifiedEppSession(config, verified);
    fs.rmSync(files.handoff, { force: true });
    success = true;
    report("READY · independent EPP verify passed; state exported; closing owned browser");
  } catch (error) {
    if(error.code==='AUTH_PROVIDER_ERROR'){for(const page of browser?.contexts?.()[0]?.pages?.()||[])await closeRejectedAccountWindow(page).catch(()=>{});error.eppReason='AUTHORIZATION_EXPIRED';error.exitCode=1;fs.rmSync(files.handoff,{force:true});}
    if(error.code==='AUTH_SECURITY_BLOCKED'){error.eppReason='SAMSUNG_ACCOUNT_SECURITY_BLOCKED';error.exitCode=78;}
    if (guard?.lastBlocked()) {
      const denied=guard.lastBlocked();
      report(`navigation denied: ${denied.reason} ${denied.host}${denied.path}`);
      error.eppReason = denied.reason; error.exitCode = 78;
    }
    error.eppStage = error.eppStage || stage;
    if(isProvenEppRenderBlock(error))error.exitCode=78;
    // Exit 79 alone means a resumable human handoff. A terminal activation
    // denial (78) must not strand the owned Chrome indefinitely.
    humanRequired = error.exitCode === 79;
    endedReason = error.eppReason;
    writeJsonAtomically(files.handoff,{...readHandoff(files),attemptState:humanRequired?'HUMAN_PENDING':'ENDED',endedAt:new Date().toISOString(),endedStage:stage});
    if (error.exitCode === 78 || ['CORPORATE_ACTIVATION_REQUIRED', 'VERIFICATION_CODE_GATE', 'ACCESS_GATE_VISIBLE'].includes(error.eppReason)) {
      writeJsonAtomically(files.handoff, { ...readHandoff(files), blockedReason: error.eppReason, blockedAt: new Date().toISOString() });
    }
    throw error;
  } finally {
    try { await require('../utils/authBrowserTermination.cjs').boundedAuthCleanup(()=>guard?.dispose()).catch(()=>report('Navigation guard cleanup deadline; closing the owned attempt next.')); }
    finally {
      try {
      if (!success && !browser && !humanRequired) {
        try {
          if(await closeUnattachedEndedEppBrowser(config,files,{stage,humanRequired,handoff:readHandoff(files)}))
            report('Ended connection attempt: owned auth-only Chrome closed after reattachment.');
        } catch { report('Ended connection cleanup unproven; existing human or unrelated windows preserved.'); }
      }
      if (success && browser) await require('../utils/authBrowserTermination.cjs').closeOwnedAuthBrowser(browser,{profileDir:files.profile});
      if (!success && browser) try {
        const cleanup = require('../utils/authIdleBrowser.cjs');
        if(await cleanup.closeUnprovenPasswordAuthBrowser(browser,{market:config.market.toLowerCase(),environment:config.environment,rootUrl:config.rootUrl.href,profileDir:files.profile,attemptState:readHandoff(files).attemptState,passwordAttempted:readHandoff(files).passwordAttempted,reason:endedReason,humanRequired}))report('Ended unproven password attempt: owned browser closed; no credential replay.');
        if(await closeRecordedEppProviderDenial(browser,{reason:endedReason,recordedReason:readHandoff(files).blockedReason,humanRequired,profileDir:files.profile}))report('Recorded provider security denial closed; no login retry.');
        const blockedClosed = await cleanup.closeBlockedEppAuthBrowser(browser, {
          market: config.market.toLowerCase(), environment: config.environment, rootUrl: config.rootUrl.href,
          profileDir:files.profile, reason: endedReason, recordedReason: readHandoff(files).blockedReason, humanRequired,
        });
        if (blockedClosed) report('Ended refresh: recorded programme denial; owned Chrome closed');
        else if (await cleanup.closeEndedAuthBrowser(browser,{market:config.market.toLowerCase(),environment:config.environment,rootUrl:config.rootUrl.href,profileDir:files.profile,attemptState:readHandoff(files).attemptState,humanRequired})) report('Ended refresh: owned auth-only browser closed.');
        else if (await cleanup.closeIdleAuthBrowser(browser, {
          market: config.market.toLowerCase(), environment: config.environment, rootUrl: config.rootUrl.href, profileDir:files.profile, identityEntryUrl: config.identityEntryUrl?.href, humanRequired,
        })) report('Ended refresh: idle dedicated Chrome closed; no human gate was pending');
      } catch { report('Idle browser cleanup unproven; unrelated windows preserved'); }
      } finally {
        try { await require('../utils/authBrowserTermination.cjs').disconnectAuthBrowser(browser); } finally { lease.release(); }
      }
    }
  }
}

if (require.main === module) refresh(process.argv[2], process.argv[3] || "S2").catch(error => {
  const status = error.exitCode === 79 ? "HUMAN_REQUIRED" : error.exitCode === 78 ? 'BLOCKED' : error.exitCode === 73 || error.code === "AUTH_BUSY" ? "BUSY" : "FAIL";
  const code = typeof error.code === "string" && /^[A-Z_0-9]{1,60}$/.test(error.code) ? error.code : error.name;
  console.error(`[auth:epp] ${status} · ${error.eppStage || "PRECONDITIONS"} · ${error.eppReason || code} · inspect the preceding cleanup outcome; no raw provider error or credential printed.`);
  process.exitCode = error.exitCode || 1;
});
module.exports = { prepareVipEmail, manualVipGate, freshEppAccountPage, navigateFreshEppProgrammeEntry, isProvenEppRenderBlock, assertEppPasswordOutcome, closeUnattachedEndedEppBrowser, closeRecordedEppProviderDenial, prepareConfiguredEppIdentity, canContinueApprovedProgrammeGate, refresh, observe, isEppPage, needsEppBootstrap, prepareEppCookie, recoverActivatedEppLanding, assertEppAuthContinuation, reuseNativeEppSession, manualProgrammeRevalidation, completeEppAccountLogin };
