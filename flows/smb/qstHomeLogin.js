import { expect, test } from '@playwright/test';
import policy from './qstHomeLogin.cjs';
import accountLogin from '../../utils/authAccountLogin.cjs';
import lifecycle from '../../utils/authBrowserLifecycle.cjs';
import reminder from '../co/notificationReminder.cjs';
import storefront from '../../utils/authStorefrontReady.cjs';
import desktopViewport from '../../utils/desktopViewport.cjs';
import pilot from '../../utils/dstPilot.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

export async function verifyHomeLogin(browser, cfg, market, credentials, verifyMenu) {
  if (market === 'CL' && (typeof verifyMenu !== 'function' || !credentials?.email || !credentials?.password)) {
    throw Error('BLOCKED: CL_HOME_LOGIN_CREDENTIALS_AND_MENU_REQUIRED');
  }
  const login = policy.forMarket(market);
  const code = market.toLowerCase();
  if (market !== cfg.market || cfg.environment !== 'S2' || !login.isHome(cfg.baseUrl)) throw Error('Invalid Home scope');
  if (credentials) {
    const gate = await lifecycle.authBrowserSecurityGate({ market: code, environment: 'S2', slot: 'primary' });
    if (gate?.reason === 'SAMSUNG_ACCOUNT_SECURITY_BLOCKED') throw Error('BLOCKED: SAMSUNG_ACCOUNT_SECURITY_BLOCKED');
  }
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
    ...desktopViewport.desktopOptions({ width: 1920, height: 1080 }),
  });
  try {
    let denied = false;
    await context.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin !== 'https://account.samsung.com' &&
          pilot.isFinancialSubmission(request.method(), request.url())) {
        denied = true;
        return route.abort('blockedbyclient');
      }
      return route.fallback();
    });
    const page = await context.newPage();
    const menu = await test.step('Prove anonymous ' + market + ' Home and open its sign-in control', async () => {
      if (market === 'CO') await reminder.installCoNotificationReminder(page);
      await verifyDstGuestIdentity(page, cfg, market);
      await expect(page).toHaveURL(login.isHome);
      const profile = await storefront.openAuthProfile(page, { market: code });
      expect(profile.state).toBe('signed-out');
      return profile;
    });
    const proof = login.watchHomeLogin(page, credentials?.email);
    try {
      await test.step('Start Samsung Account from Home and wait for interactive sign-in', async () => {
        await menu.login.click();
        await expect.poll(proof.accountReached, { timeout: 60000 }).toBe(true);
        const account = page.locator('input#account, input[type="email"], input[name="email"], #iptLgnPlnID')
          .filter({ visible: true }).first();
        await expect(account).toBeVisible({ timeout: 30000 });
        expect(login.isAccount(new URL(page.url()))).toBe(true);
        if (credentials) {
          try {
            await accountLogin.completeAccountLogin(page, {
              market: code, hostname: cfg.baseUrl.hostname, credentials, privateTestInput: true, timeout: 240000,
              log(message) {
                if (message.includes('HUMAN_REQUIRED')) console.log('[Home] HUMAN_REQUIRED: complete CAPTCHA/MFA in this window.');
                if (message.endsWith('configured email populated')) console.log('[Home] Email populated.');
                if (message.endsWith('configured password populated')) console.log('[Home] Password populated.');
              },
            });
          } catch (error) {
            if (error.code === 'AUTH_SECURITY_BLOCKED') throw Error('BLOCKED: SAMSUNG_ACCOUNT_SECURITY_BLOCKED');
            if (error.exitCode === 79) throw Error('BLOCKED: HOME_ACCOUNT_MANUAL_REVIEW_REQUIRED');
            throw Error('HOME_SIGN_IN_FAILED_NO_RETRY');
          }
        } else {
          console.log('[CO] Complete Samsung Account login and any CAPTCHA/MFA in the opened window.');
        }
        await expect.poll(proof.authenticatedHome, { timeout: credentials ? 60000 : 240000,
          message: 'Registered current user on the returned ' + market + ' Home' }).toBe(true);
      });
      await test.step('Prove logout is available on the returned Home', async () => {
        const result = await storefront.openAuthProfile(page, { market: code });
        expect(result.state).toBe('authenticated');
        await expect(result.logout).toBeVisible();
        if (verifyMenu) await verifyMenu(page, result);
        // A new users/current GET must resolve before rechecking identity.
        await expect.poll(proof.authenticatedHome, {
          timeout: 30000, message: 'Registered identity on Home after opening the profile',
        }).toBe(true);
        await expect(result.logout).toBeVisible();
        expect(proof.authenticatedHome()).toBe(true);
        expect(denied).toBe(false);
      });
      return { startedAsGuest: true, operatorAssisted: true, registeredHome: true, logoutVisible: true };
    } finally {
      proof.stop();
      await test.info().attach('Home identity checks', {
        body: JSON.stringify(proof.diagnostics()), contentType: 'application/json',
      });
    }
  } finally { await context.close(); }
}
