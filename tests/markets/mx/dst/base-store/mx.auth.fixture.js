import { test as base, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import path from "node:path";
import mxConfigModule from "../../../../../utils/mxConfig";
import mxAuthState from "../../../../../utils/mxAuthState";
import mxStagingGuard from "../../../../../utils/mxStagingGuard";
import { installBusinessNetworkEvidence } from "../../../../../utils/businessNetworkEvidence";

const { getMxConfig } = mxConfigModule;
const {
  AUTH_STATE_PATH,
  applyAuthSessionStorage,
  hasAuthState,
  installPersistedBrowserState,
  markAuthStateVerified,
  refreshAuthenticatedState,
  validateCurrentPageAuthenticated,
  validateAuthenticatedSession,
} = mxAuthState;
const { assertMxStagingPage } = mxStagingGuard;

export async function maximizeMxWindow(page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { windowId, bounds } = await cdp.send("Browser.getWindowForTarget");
    if (["minimized", "fullscreen"].includes(bounds.windowState)) {
      await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
    }
    if (bounds.windowState !== "maximized") await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "maximized" } });
    await expect.poll(async () => (await cdp.send("Browser.getWindowBounds", { windowId })).bounds.windowState,
      { message: "MX desktop authentication requires a maximized browser window.", timeout: 5000 }).toBe("maximized");
  } finally { await cdp.detach(); }
  await page.bringToFront();
}

function isRecoverableAuthFailure(error) {
  const message = String(error?.message || error || "");
  return /session is expired|access\/auth state is not usable|setup cookie is no longer valid/i.test(message);
}

function autoRenewAllowed() {
  if (process.env.MX_AUTH_AUTO_RENEW === "0") return false;
  if (process.env.CI && process.env.MX_AUTH_AUTO_RENEW !== "1") return false;
  return true;
}

async function renewMxAuthSession({ context, page, mxConfig }) {
  if (!autoRenewAllowed()) {
    throw new Error(
      "MX authenticated session expired and automatic renewal is disabled in this runtime. " +
      "Set MX_AUTH_AUTO_RENEW=1 only where interactive Samsung Account verification can be completed safely."
    );
  }

  console.warn(`[mx-auth] ${mxConfig.environment || process.env.MX_QST_ENVIRONMENT || "MX"} session expired; starting one controlled auth renewal.`);

  const loginScript = path.resolve("scripts/auth-login-mx.cjs");
  const renewal = spawnSync(process.execPath, [loginScript], {
    stdio: "inherit",
    env: {
      ...process.env,
      MX_QST_ENVIRONMENT: process.env.MX_QST_ENVIRONMENT || mxConfig.environment || "S1",
    },
  });

  if (renewal.error) {
    throw new Error(`MX auth renewal could not start: ${renewal.error.message}`);
  }
  if (renewal.status !== 0) {
    throw new Error(
      `MX auth renewal did not complete successfully (exit ${renewal.status ?? "unknown"}). ` +
      "If Samsung Account shows CAPTCHA/MFA, complete it in the dedicated Chrome window and let the auth flow return to the MX storefront."
    );
  }

  await installPersistedBrowserState(context, page);
  await validateAuthenticatedSession(page);
  await refreshAuthenticatedState(context, page);
  markAuthStateVerified();
  console.log("[mx-auth] authenticated session renewed and reloaded into the current test context.");
}

// A direct Home login starts as a guest and must never install or refresh
// a saved session. Its own spec verifies the lease and the returned identity.
const freshHome = process.env.MX_QST_HOME_LOGIN === 'interactive' &&
  process.env.MX_QST_TARGET_IDS === 'SAM-24962' && process.env.TEST_SUITE === 'P1/QST' &&
  !process.env.CI && !process.env.JENKINS_URL;
// An explicit logout request must never fall back to saved-session renewal
// or to the campaign's cart reset. The spec checks its direct-run lease.
const freshLogout = Boolean(process.env.MX_QST_CART_LOGOUT || process.env.MX_QST_DIRECT_LOGOUT_ID);

export const test = base.extend({
  mxConfig: async ({}, use) => {
    await use(getMxConfig());
  },
  qstBusinessScenario: [async ({}, use, testInfo) => {
    const samId = testInfo.title.match(/SAM-\d+/)?.[0];
    const businessTitle = testInfo.title.includes(" - ")
      ? testInfo.title.split(" - ").slice(1).join(" - ")
      : "Execute and validate authenticated MX QST business scenario";
    await base.step(`${samId ? `${samId} · ` : ""}${businessTitle}`, async () => {
      await use();
    });
  }, { auto: true }],
  storageState: freshHome || freshLogout ? { cookies: [], origins: [] } : hasAuthState() ? AUTH_STATE_PATH : undefined,
  viewport: async ({ headless }, use) => {
    await use(headless ? { width: 1440, height: 900 } : null);
  },
  deviceScaleFactor: async ({ headless }, use) => {
    await use(headless ? 1 : undefined);
  },
  launchOptions: { args: ["--start-maximized"] },
});

test.beforeAll(async () => {
  if (!process.env.CI) return;

  const suite = String(process.env.TEST_SUITE || "").toUpperCase();
  if (suite === "AUTH/REGISTERED") {
    console.warn("[mx-auth] AUTH SAFE validates the current Jenkins credential, but the Samsung session may rotate during this build.");
    console.warn("[mx-auth] Before a later P1 campaign, refresh + verify locally, re-upload the primary auth/session credentials, then run P1 directly.");
  } else if (suite === "P1/QST") {
    console.log("[mx-auth] P1 lifecycle policy: use freshly refreshed + verified Jenkins credentials and run P1 directly after upload.");
    console.log("[mx-auth] Do not run AUTH SAFE between credential upload and this P1 campaign.");
  }
});

if (freshHome || freshLogout) {
  test.use({ trace: 'off', video: 'off', screenshot: 'off' });
  test.beforeEach(async ({}, info) => {
    if (freshLogout) {
      if (freshHome || !info.title.startsWith('SAM-24986 ')) throw Error('MX_CART_SWITCH_SINGLE_CASE_REQUIRED');
      return;
    }
    if (!info.title.startsWith('SAM-24962 ')) throw Error('MX_HOME_LOGIN_SINGLE_CASE_REQUIRED');
  });
} else {
  test.beforeEach(prepareRegisteredSession);
  test.afterEach(preserveRegisteredSession);
}

async function prepareRegisteredSession({ context, page, mxConfig, headless }, testInfo) {
  testInfo.setTimeout(780000);
  test.skip(!hasAuthState(), "Dedicated MX authenticated state is required.");

  // Authenticated QSTs use a different fixture from the guest/safe lane. Install
  // the same curated business API listener here so registered cart/checkout/
  // delivery/payment/order evidence reaches Allure as well. Keep DST/auth-only
  // runs clean unless the test itself is tagged QST or the active suite is P1/QST.
  const qstEvidenceEnabled = /@qst\b/i.test(testInfo.title) || /P1|QST/i.test(String(process.env.TEST_SUITE || ""));
  if (qstEvidenceEnabled) installBusinessNetworkEvidence(page, testInfo, "MX");

  await applyAuthSessionStorage(context);
  if (!headless) await maximizeMxWindow(page);

  try {
    await validateAuthenticatedSession(page);
  } catch (error) {
    if (!isRecoverableAuthFailure(error)) throw error;
    await renewMxAuthSession({ context, page, mxConfig });
  }

  await assertMxStagingPage(page, "MX authenticated fixture");
  await refreshAuthenticatedState(context, page);
  markAuthStateVerified();
  await page.mouse.move(20, 500);
  await page.keyboard.press("Escape");
  await page
    .locator('[role="menu"].profile-menu')
    .filter({ hasText: /Cerrar Sesi[oó]n/i })
    .filter({ visible: true })
    .waitFor({ state: "hidden", timeout: 30000 });
}

async function preserveRegisteredSession({ context, page, mxConfig }, testInfo) {
  if (!hasAuthState() || page.url() === "about:blank") return;
  const currentUrl = page.url();
  if (/^chrome-error:\/\/chromewebdata\//i.test(currentUrl)) return;
  const paymentTc = testInfo.title.includes("SAM-25002") || testInfo.title.includes("SAM-25010");
  if (paymentTc && process.env.ALLOW_PAYMENT_SUBMIT === "1" && testInfo.status === "failed" &&
      new URL(currentUrl).hostname === "www.mercadopago.com.mx") return;
  await assertMxStagingPage(page, "MX authenticated final environment guard");
  if (testInfo.status === "passed") {
    try {
      await page.goto(mxConfig.baseUrl.href, { waitUntil: "domcontentloaded", timeout: 60000 });
      await validateCurrentPageAuthenticated(page);
      await refreshAuthenticatedState(context, page);
      markAuthStateVerified();
    } catch {
      console.warn("[mx-auth] Session could not be revalidated after the test; preserving the last authenticated state.");
    }
  }
}
export { expect };
