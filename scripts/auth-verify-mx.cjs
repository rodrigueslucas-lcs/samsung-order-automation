const { observeAuthHealthContext } = require('../utils/authHealthAudit.cjs');
const { verificationExitCode, reportVerificationIssue } = require('../utils/authVerificationResult.cjs');
const { chromium } = require("@playwright/test");
const { prepareAuthBrowserWindow } = require("../utils/authBrowserWindow.cjs");
const fs = require("node:fs");
const { writeJsonAtomically } = require("../utils/atomicJson");
const { resolveMxEnvironment } = require("../utils/mxConfig");
const target = resolveMxEnvironment();
const {
  AUTH_SESSION_STORAGE_PATH,
  applyAuthSessionStorage,
  markAuthStateVerified,
  requireAuthState,
  validateAuthenticatedSession,
} = require("../utils/mxAuthState");

function writeJsonSecurely(destination, value) {
  writeJsonAtomically(destination, value);
}

async function verifyMxAuthentication() {
  const ci = ["1", "true"].includes(String(process.env.CI || "").toLowerCase());
  const headless = ci || process.env.AUTH_KEEPALIVE === "1" || process.env.MX_QST_HEADLESS === "1";
  const launchOptions = {
    headless,
    args: headless ? [] : ["--start-maximized"],
    channel: "chrome",
  };
  const navigationTimeout = ci ? 120000 : 60000;

  // The QST runtime uses the installed Chrome channel unless video capture is
  // enabled. Verify the transported session in that same browser family so the
  // readiness gate does not reject a valid Chrome session only because bundled
  // Chromium has different Samsung session behavior.

  // A headless Jenkins worker owns a single local Playwright browser. Avoid a
  // second WebSocket transport and the interactive desktop's profile inventory.
  const verifier = ci ? null : await require('../utils/authBrowserTermination.cjs').launchAuthVerifier(chromium,launchOptions);
  const browser = verifier ? verifier.browser : await chromium.launch(launchOptions);
  let context;
  let primaryError;
  let healthAudit;
  try {
    context = await browser.newContext({
      storageState: requireAuthState(),
      viewport: headless ? { width: 1440, height: 900 } : null,
    });
    await applyAuthSessionStorage(context, { guardFuturePages: false });
    healthAudit = observeAuthHealthContext(context);
    const page = await context.newPage();
    if (!headless) await prepareAuthBrowserWindow(page);
    page.setDefaultNavigationTimeout(navigationTimeout);
    page.setDefaultTimeout(ci ? 90000 : 60000);

    console.log(`[auth:verify:mx] fresh ${target.name} MX browser context created`);
    console.log(`[auth:verify:mx] target: ${target.name} | MX | ${target.hostname}`);
    console.log(`[auth:verify:mx] runtime: ${ci ? "CI Chrome" : "local Chrome"} | ${headless ? "headless" : "headed"}`);

    try {
      await validateAuthenticatedSession(page);
    } catch (error) {
      let safeUrl = "unavailable";
      let safeTitle = "unavailable";
      try {
        const current = new URL(page.url());
        safeUrl = `${current.origin}${current.pathname}`;
      } catch {}
      try { safeTitle = (await page.title()).slice(0, 120); } catch {}
      let readyState = "unavailable";
      let bodyChars = "unavailable";
      let profileButtons = "unavailable";
      try {
        const safeDom = await page.evaluate(() => ({
          readyState: document.readyState,
          bodyChars: document.body?.innerText?.length || 0,
        }));
        readyState = safeDom.readyState;
        bodyChars = safeDom.bodyChars;
        profileButtons = await page.getByRole("button", { name: "My Profile", exact: true }).count();
      } catch {}
      console.error(`[auth:verify:mx] diagnostic url: ${safeUrl}`);
      console.error(`[auth:verify:mx] diagnostic title: ${safeTitle}`);
      console.error(`[auth:verify:mx] diagnostic document: readyState=${readyState} bodyChars=${bodyChars} myProfileButtons=${profileButtons}`);

      const message = String(error?.message || error);
      const storefrontDidNotRender = /storefront did not render My Profile/i.test(message);
      if (ci && storefrontDidNotRender && Number(bodyChars) < 100) {
        const runtimeError = new Error(
          `MX ${target.name} storefront did not render usable content in Jenkins CI Chrome; authentication could not be evaluated. This is a CI/storefront runtime failure, not proof that the saved Samsung session expired.`
        );
        runtimeError.name = "MxStorefrontRuntimeError";
        throw runtimeError;
      }
      throw error;
    }

    console.log(`[auth:verify:mx] Cerrar sesión validated in a fresh ${target.name} MX context`);
    writeJsonAtomically(requireAuthState(), await context.storageState({ indexedDB: true }));
    const sessionStorage = await page.evaluate(() =>
      Object.fromEntries(
        Array.from({ length: window.sessionStorage.length }, (_, index) => {
          const key = window.sessionStorage.key(index);
          return [key, window.sessionStorage.getItem(key)];
        }).filter(([key]) => key !== null)
      )
    );
    writeJsonSecurely(AUTH_SESSION_STORAGE_PATH, sessionStorage);
    markAuthStateVerified();
    healthAudit.persisted();
    console.log("[auth:verify:mx] refreshed MX session state preserved and marked as verified for the target environment");
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    try {
      healthAudit?.report();
    } finally {
      try {
        if (verifier) await verifier.close();
        else {
          try { await context?.close(); } finally { await browser.close(); }
          if (browser.isConnected()) throw Error('MX verifier still connected');
        }
      } catch (error) {
        console.error('[auth:verify:mx] Browser cleanup failed');
        if (!primaryError) throw Object.assign(Error('MX verifier cleanup failed'), { code: 'MX_VERIFIER_CLEANUP' });
      }
    }
  }
}

verifyMxAuthentication().catch((error) => {
  const summary = String(error.message || "unknown error")
    .split("\n", 1)[0]
    .replace(/([?&][^=\s]+)=([^&\s]+)/g, "$1=<redacted>");
  console.error(`[auth:verify:mx] ${error.name}: ${summary}`);
  reportVerificationIssue(error);
  process.exitCode = error.code === 'MX_VERIFIER_CLEANUP' && process.env.AUTH_KEEPALIVE !== '1'
    ? 22 : verificationExitCode(error);
});
