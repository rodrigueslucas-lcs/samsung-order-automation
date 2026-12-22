import account from '../../utils/authAccountLogin.cjs';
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

export async function runEppLogin(browser, info, market, suite = 'DST') {
  const login = suite === 'QST' ? policy.forQst(market) : policy.forMarket(market);
  const cfg = config.getEppConfig(market);
  login.assertLoginRun(cfg, info);
  const credentials = session.getPrimaryEppCredentials(cfg);
  const expectedEmail = credentials.email;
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
    async function assertAccessGate() {
      if (suite !== 'QST') return;
      const url = new URL(page.url());
      if (url.origin !== cfg.rootUrl.origin || !url.pathname.startsWith(cfg.rootUrl.pathname)) return;
      const state = await access.observeEppAccess(page, cfg);
      login.assertAccess(state);
    }

    await test.step('Open the EPP programme in a fresh browser and start Samsung Account once', async () => {
      await bootstrapEppAccess(page, cfg);
      await page.goto(cfg.rootUrl.href, { waitUntil: 'commit', timeout: 60000 });
      const button = access.eppAccountLoginAction(page);
      const profile = storefront.authProfileControl(page);
      const onAccount = () => new URL(page.url()).origin === 'https://account.samsung.com';
      await expect.poll(async () => {
        assertAllowed();
        await assertAccessGate();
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
      assertAllowed();
      try {
        await account.completeAccountLogin(page, {
          market: market.toLowerCase(), hostname: cfg.rootUrl.hostname, credentials,
          timeout: 240000, privateTestInput: true,
          log(message) {
            if (message.includes('HUMAN_REQUIRED')) console.log('[EPP] HUMAN_REQUIRED: complete CAPTCHA/MFA in this window.');
            if (message.endsWith('configured email populated')) console.log('[EPP] Email populated.');
            if (message.endsWith('configured password populated')) console.log('[EPP] Password populated.');
          },
        });
      } catch (error) {
        if (error.code === 'AUTH_SECURITY_BLOCKED') throw Error('BLOCKED: EPP_ACCOUNT_SECURITY_DENIED_NO_RETRY');
        if (error.exitCode === 79) throw Error('BLOCKED: EPP_ACCOUNT_MANUAL_REVIEW_REQUIRED');
        throw Error('EPP_ACCOUNT_SIGN_IN_FAILED_NO_RETRY');
      }
      await expect.poll(async () => {
        assertAllowed();
        await assertAccessGate();
        return proof.accepted();
      }, { timeout: 60000, message: 'Registered user and programme access on the returned Home' }).toBe(true);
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
    evidence.recordBusinessEvidence(info, { zephyrId: login.id, market, store: 'EPP', suite,
      environment: 'S2', programme: cfg.program, operatorAssisted: true, registeredHome: true,
      programmeAccess: true, logoutVisible: true });
  } catch (error) {
    if (proof) {
      const summary = JSON.stringify(proof.diagnostic());
      console.log('[EPP] Login proof ' + summary);
      await info.attach('EPP login proof', { body: summary, contentType: 'application/json' });
    }
    throw error;
  } finally {
    proof?.stop();
    try { await guard?.dispose(); } finally { await context.close(); }
  }
}
