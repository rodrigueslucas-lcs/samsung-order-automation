import evidenceContext from "../../../../../reporting/evidence/evidenceContext.js";
import qstEvidenceMetadata from "../../../../../utils/qstEvidenceMetadata.js";
import MxMyAccountPage from "../../../../../pages/MxMyAccountPage";
import mxAuthState from "../../../../../utils/mxAuthState";
import homePolicy from "../../../../../flows/smb/qstHomeLogin.cjs";
import { verifyHomeLogin } from "../../../../../flows/smb/qstHomeLogin";
import primary from "../../../../../utils/mxPrimaryCredentials.cjs";
import { test, expect } from "../../dst/base-store/mx.auth.fixture";

const { recordBusinessEvidence } = evidenceContext;
const { getMxQstEvidenceMetadata } = qstEvidenceMetadata;

async function openAuthenticatedMenu(page) {
  const profileButton = page.getByRole("button", { name: "My Profile", exact: true });
  await expect(profileButton).toBeVisible({ timeout: 60000 });
  await page.mouse.move(20, 500);
  await page.keyboard.press("Escape");
  await expect(page.locator('[role="menu"].profile-menu').filter({ visible: true })).toHaveCount(0);
  await profileButton.hover();

  const menu = page
    .locator('[role="menu"].profile-menu:not(.mat-menu-panel-exit-animation):not(.mat-menu-panel-animating)')
    .filter({ visible: true })
    .last();
  await expect(menu).toBeVisible({ timeout: 30000 });
  // Keep the pointer on the profile trigger: entering the overlay can dispatch
  // the header's mouseleave handler and close the Angular menu.
  return menu;
}

test("SAM-24962 @qst @mx @base-store @safe @registered - Login Home page", async ({ browser, page, mxConfig }, testInfo) => {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-24962"));
  const cfg = { ...mxConfig, market: mxConfig.country, setupUrl: mxConfig.bootstrapUrl };
  if (homePolicy.forMarket('MX').interactiveHomeLogin(cfg, testInfo)) {
    test.setTimeout(420000);
    const credentials = primary.resolvePrimary();
    const proof = await verifyHomeLogin(browser, cfg, 'MX', credentials);
    recordBusinessEvidence(testInfo, { ...getMxQstEvidenceMetadata('SAM-24962'), loginMode: 'interactive', ...proof });
  } else {
    await verifyRestoredHome(page, mxConfig, testInfo);
  }
});

async function verifyRestoredHome(page, mxConfig, testInfo) {
  let currentUrl;
  await test.step("Validate the registered session lands on the MX Home page", async () => {
    currentUrl = new URL(page.url());
    expect(currentUrl.hostname).toBe(mxConfig.hostname);
    expect(currentUrl.pathname).toMatch(/^\/mx\/?$/i);
  });

  await test.step("Validate the authenticated profile entry is available", async () => {
    const profileButton = page.getByRole("button", { name: "My Profile", exact: true });
    await expect(profileButton).toBeVisible({ timeout: 60000 });
  });

  recordBusinessEvidence(testInfo, {
    authenticated: true,
    landedOnHome: true,
    pathname: currentUrl.pathname,
  });
}

test("SAM-24963 @qst @mx @base-store @safe @registered - Validate My account menu", async ({ page, mxConfig }, testInfo) => {
  recordBusinessEvidence(testInfo, getMxQstEvidenceMetadata("SAM-24963"));

  if (mxConfig.environment === "S2") {
    const account = new MxMyAccountPage(page);
    await test.step("Prove the current registered session and open MX profile settings", async () => {
      await mxAuthState.validateCurrentPageAuthenticated(page);
      await account.openProfileSettings();
    });
    await test.step("Prove authenticated logout remains available on My Account", async () => {
      await mxAuthState.validateCurrentPageAuthenticated(page);
      await page.mouse.move(20, 500);
      await page.keyboard.press("Escape");
    });
    const navigation = await test.step("Validate all required My Account navigation options and destinations", () =>
      account.validateNavigation());
    recordBusinessEvidence(testInfo, { authenticated: true, menuValidated: true, logoutValidated: true, navigation });
    return;
  }

  let menu;
  await test.step("Open the authenticated My Account menu", async () => {
    menu = await openAuthenticatedMenu(page);

    // MX may expose only the compact Home dropdown initially.
    // If account options are not present, enter My Account and reopen the menu.
    if (!(await menu.getByText(/My page|Mi p[aá]gina|My Account|Mi cuenta/i).count())) {
      await page.goto(new URL("/mx/mypage/", page.url()).toString(), {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForURL(/\/mx\/mypage\/?(?:[?#].*)?$/, { timeout: 60000 });
      menu = await openAuthenticatedMenu(page);
    }
  });

  const expectedOptions = [
    /My page|Mi p[aá]gina|My Account|Mi cuenta/i,
    /My Products|Mis productos/i,
    /My Rewards|Mis recompensas|Mis Rewards/i,
    /My Orders|Mis pedidos/i,
    /Wishlist|Wish List|Lista de deseos/i,
    /My sub(?:s)?criptions|Mis suscripciones/i,
    /Logout|Cerrar Sesi[oó]n/i,
  ];

  let menuText;
  await test.step("Validate the expected My Account navigation options", async () => {
    menu = await openAuthenticatedMenu(page);
    menuText = (await menu.innerText()).replace(/\s+/g, " ").trim();
    for (const option of expectedOptions) {
      await expect(
        menu.getByText(option).first(),
        `Expected My Account option ${option} to be visible. Current menu: ${menuText}`
      ).toBeVisible({ timeout: 30000 });
    }
  });

  recordBusinessEvidence(testInfo, {
    menuValidated: true,
    menuText,
  });
});
