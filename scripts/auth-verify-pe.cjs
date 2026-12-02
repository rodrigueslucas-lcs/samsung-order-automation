const { observeAuthHealthContext } = require('../utils/authHealthAudit.cjs');
const { verificationExitCode, reportVerificationIssue } = require('../utils/authVerificationResult.cjs');
const { chromium } = require("@playwright/test");
const { prepareAuthBrowserWindow } = require("../utils/authBrowserWindow.cjs");
const { writeJsonAtomically } = require("../utils/atomicJson");
const {
  PE_AUTH_SESSION_STORAGE_PATH,
  getPeAuthState,
  markPeAuthStateVerified,
} = require("../utils/peAuthState");
const { getPeQstConfig } = require("../config/markets/pe");

function writeJsonSecurely(destination, value) {
  writeJsonAtomically(destination, value);
}

function isTransientNavigationError(error) {
  return /ERR_CONNECTION_TIMED_OUT|ERR_NETWORK_CHANGED|ERR_ABORTED|frame was detached/i.test(
    String(error?.message || error)
  );
}

async function safeDiagnostic(page) {
  let url = "unavailable";
  let title = "unavailable";
  let readyState = "unavailable";
  let bodyChars = 0;
  let profileButtons = 0;
  try {
    const current = new URL(page.url());
    url = `${current.origin}${current.pathname}`;
  } catch {}
  try { title = (await page.title()).slice(0, 120); } catch {}
  try {
    const dom = await page.evaluate(() => ({
      readyState: document.readyState,
      bodyChars: document.body?.innerText?.length || 0,
    }));
    readyState = dom.readyState;
    bodyChars = dom.bodyChars;
    profileButtons = await page.getByRole("button", { name: "My Profile", exact: true }).count();
  } catch {}
  return { url, title, readyState, bodyChars, profileButtons };
}

async function verifyPeAuthentication() {
  const config = getPeQstConfig();
  const auth = getPeAuthState();
  const ci = ["1", "true"].includes(String(process.env.CI || "").toLowerCase());
  const headless = ci || process.env.AUTH_KEEPALIVE === "1";
  const verifier = await require('../utils/authBrowserTermination.cjs').launchAuthVerifier(chromium,{
    channel: "chrome",
    headless,
    args: headless ? [] : ["--start-maximized"],
  });

  const browser = verifier.browser;
  let healthAudit;
  try {
    const context = await browser.newContext({
      storageState: auth.requireAuthState(),
      viewport: headless ? { width: 1440, height: 900 } : null,
    });
    await auth.applyAuthSessionStorage(context, { guardFuturePages: false });
    healthAudit = observeAuthHealthContext(context);
    const page = await context.newPage();
    if (!headless) await prepareAuthBrowserWindow(page);
    page.setDefaultNavigationTimeout(ci ? 120000 : 60000);
    page.setDefaultTimeout(ci ? 90000 : 60000);

    console.log(`[auth:verify:pe] fresh ${config.environment} PE browser context created`);
    console.log(`[auth:verify:pe] target: ${config.environment} | PE | ${config.baseUrl.hostname}`);
    console.log(`[auth:verify:pe] runtime: ${ci ? "CI Chrome" : "local Chrome"} | ${headless ? "headless" : "headed"}`);

    let lastError;
    const attempts = process.env.AUTH_KEEPALIVE === "1" ? 1 : 3;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        await auth.validateAuthenticatedSession(page);
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        const diagnostic = await safeDiagnostic(page);
        console.error(`[auth:verify:pe] attempt ${attempt}/${attempts} diagnostic url: ${diagnostic.url}`);
        console.error(`[auth:verify:pe] attempt ${attempt}/${attempts} diagnostic title: ${diagnostic.title}`);
        console.error(
          `[auth:verify:pe] attempt ${attempt}/${attempts} diagnostic document: readyState=${diagnostic.readyState} bodyChars=${diagnostic.bodyChars} myProfileButtons=${diagnostic.profileButtons}`
        );

        const message = String(error?.message || error);
        const transientNavigation = isTransientNavigationError(error);
        const storefrontDidNotRender = /storefront did not render My Profile/i.test(message);
        const runtimeBlank = storefrontDidNotRender && Number(diagnostic.bodyChars) < 100;
        const retryableRuntimeFailure = transientNavigation || runtimeBlank;

        if (!retryableRuntimeFailure || attempt === attempts) {
          if (ci && runtimeBlank && !transientNavigation) {
            const runtimeError = new Error(
              `PE ${config.environment} storefront did not render usable content in Jenkins CI Chrome after ${attempts} attempts; authentication could not be evaluated. This is a CI/storefront runtime failure, not proof that the saved Samsung session expired.`
            );
            runtimeError.name = "PeStorefrontRuntimeError";
            throw runtimeError;
          }
          throw error;
        }

        const reason = transientNavigation ? "transient navigation/network failure" : "blank storefront runtime";
        console.warn(`[auth:verify:pe] ${reason}; retrying with a fresh navigation (${attempt + 1}/${attempts})`);
        await page.waitForTimeout(3000);
        try { await page.goto("about:blank"); } catch {}
      }
    }
    if (lastError) throw lastError;

    console.log(`[auth:verify:pe] authenticated profile action validated in a fresh ${config.environment} PE context`);

    writeJsonAtomically(auth.requireAuthState(), await context.storageState({ indexedDB: true }));
    const sessionStorage = await page.evaluate(() =>
      Object.fromEntries(
        Array.from({ length: window.sessionStorage.length }, (_, index) => {
          const key = window.sessionStorage.key(index);
          return [key, window.sessionStorage.getItem(key)];
        }).filter(([key]) => key !== null)
      )
    );
    writeJsonSecurely(PE_AUTH_SESSION_STORAGE_PATH, sessionStorage);
    markPeAuthStateVerified();
    healthAudit.persisted();
    console.log(`[auth:verify:pe] refreshed ${config.environment} PE session state preserved and marked as verified for the test fixture`);
  } finally {
    try { healthAudit?.report(); } finally { await verifier.close(); }
  }
}

verifyPeAuthentication().catch((error) => {
  const summary = String(error.message || "unknown error")
    .split("\n", 1)[0]
    .replace(/([?&][^=\s]+)=([^&\s]+)/g, "$1=<redacted>");
  console.error(`[auth:verify:pe] ${error.name}: ${summary}`);
  reportVerificationIssue(error);
  process.exitCode = verificationExitCode(error);
});
