import { test, expect } from '@playwright/test';
import config from '../../config/markets/epp';
import { bootstrapEppAccess } from '../eppStorefront';
import policy from './dstEppLogin.cjs';
import desktop from '../../utils/desktopViewport.cjs';
import session from '../../utils/eppSession.cjs';
import navigation from '../../utils/eppNavigationGuard.cjs';
import overlays from '../../utils/eppStorefrontOverlays.cjs';
import storefront from '../../utils/authStorefrontReady.cjs';
import access from '../../utils/eppAccessState.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runEppLogin(browser, info, market) {
  const login = policy.forMarket(market);
  const cfg = config.getEppConfig(market);
  login.assertLoginRun(cfg, info);
  const expectedEmail = session.getPrimaryEppCredentials(cfg).email;
  const context = await browser.newContext({
    ...desktop.desktopOptions({ width: 1920, height: 1080 }),
    storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
  });
  let guard, proof, denied = false;
  try {
    await context.route('**/*', route => {
      const request = route.request();
      if (!login.blockMutation(request.method(), request.url())) return route.fallback();
      denied = true;
      return route.abort('blockedbyclient');
    });
    guard = await navigation.installEppNavigationGuard(context, cfg);
    const page = await context.newPage();
    await guard.protectPage(page);
    await overlays.installEppOverlayDismissal(page, cfg);
    proof = login.watchLogin(page, cfg, expectedEmail);
    function assertAllowed() {
      proof.assertAllowed();
      if (denied || guard.lastBlocked()) throw Error('BLOCKED: ' + market + '_EPP_LOGIN_REQUEST_DENIED');
    }

    await test.step('Open the EPP programme in a fresh browser and start Samsung Account once', async () => {
      await bootstrapEppAccess(page, cfg);
      await page.goto(cfg.rootUrl.href, { waitUntil: 'commit', timeout: 60000 });
      const button = access.eppAccountLoginAction(page);
      const profile = storefront.authProfileControl(page);
      const onAccount = () => new URL(page.url()).origin === 'https://account.samsung.com';
      await expect.poll(async () => {
        assertAllowed();
        return onAccount() || await button.isVisible() || await profile.isVisible();
      }, { timeout: 45000 }).toBe(true);
      if (onAccount()) return;
      if (!login.isProgramme(page.url())) throw Error(market + '_EPP_PROGRAMME_ENTRY_REQUIRED');
      let action = button;
      if (!await button.isVisible()) {
        const menu = await storefront.openAuthProfile(page, { market: market.toLowerCase(), prepareWindow: async () => {} });
        expect(menu.state).toBe('signed-out');
        action = menu.login;
      }
      await page.waitForFunction(() => typeof window.samsung?.account?.signIn === 'function', null, { timeout: 30000 });
      assertAllowed();
      if (!login.isProgramme(page.url())) throw Error(market + '_EPP_PROGRAMME_ENTRY_REQUIRED');
      await action.click();
    });

    await test.step('Verify the Samsung Account form and await the authenticated programme return', async () => {
      const field = page.locator('input#account, input[type="email"], input[name="email"], #iptLgnPlnID')
        .filter({ visible: true }).first();
      await expect.poll(async () => {
        assertAllowed();
        return new URL(page.url()).origin === 'https://account.samsung.com' && await field.isVisible();
      }, { timeout: 60000 }).toBe(true);
      proof.sawAccountForm();
      console.log('[EPP] Complete sign-in and any CAPTCHA/MFA in the opened window.');
      await expect.poll(async () => {
        assertAllowed();
        return proof.accepted();
      }, { timeout: 240000, message: 'Registered user and programme access on the returned Home' }).toBe(true);
    });

    await test.step('Check the authenticated programme homepage without navigating again', async () => {
      await storefront.authProfileControl(page).waitFor({ state: 'visible', timeout: 30000 });
      const menu = await storefront.openAuthProfile(page, { market: market.toLowerCase(), prepareWindow: async () => {} });
      expect(menu.state).toBe('authenticated');
      await expect(menu.logout).toBeVisible();
      const state = await access.observeEppAccess(page, cfg);
      expect(state.reason).toBe('AUTHENTICATED_EPP_HOMEPAGE');
      expect(await proof.accepted()).toBe(true);
      assertAllowed();
    });
    evidence.recordBusinessEvidence(info, { zephyrId: login.id, market, store: 'EPP', suite: 'DST',
      environment: 'S2', programme: cfg.program, operatorAssisted: true, registeredHome: true,
      programmeAccess: true, logoutVisible: true });
  } finally {
    proof?.stop();
    try { await guard?.dispose(); } finally { await context.close(); }
  }
}
