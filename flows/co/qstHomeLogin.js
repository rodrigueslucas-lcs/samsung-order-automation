import { expect, test } from '@playwright/test';
import login from './qstHomeLogin.cjs';
import reminder from './notificationReminder.cjs';
import storefront from '../../utils/authStorefrontReady.cjs';
import desktopViewport from '../../utils/desktopViewport.cjs';
import pilot from '../../utils/dstPilot.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

export async function verifyCoHomeLogin(browser, cfg) {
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
    const menu = await test.step('Prove anonymous CO Home and open its sign-in control', async () => {
      await reminder.installCoNotificationReminder(page);
      await verifyDstGuestIdentity(page, cfg, 'CO');
      await expect(page).toHaveURL(login.isHome);
      const profile = await storefront.openAuthProfile(page, { market: 'co' });
      expect(profile.state).toBe('signed-out');
      return profile;
    });
    const proof = login.watchHomeLogin(page);
    try {
      await test.step('Start Samsung Account from Home and wait for interactive sign-in', async () => {
        await menu.login.click();
        await expect.poll(proof.accountReached, { timeout: 60000 }).toBe(true);
        const account = page.locator('input#account, input[type="email"], input[name="email"], #iptLgnPlnID')
          .filter({ visible: true }).first();
        await expect(account).toBeVisible({ timeout: 30000 });
        expect(login.isAccount(new URL(page.url()))).toBe(true);
        // The operator enters credentials and completes any challenge in the
        // headed browser. Never save or replay an account or a login action.
        console.log('[CO] Complete Samsung Account login and any CAPTCHA/MFA in the opened window.');
        await expect.poll(proof.authenticatedHome, { timeout: 240000,
          message: 'Registered current user on the returned CO Home' }).toBe(true);
      });
      await test.step('Prove logout is available on the returned Home', async () => {
        const result = await storefront.openAuthProfile(page, { market: 'co' });
        expect(result.state).toBe('authenticated');
        await expect(result.logout).toBeVisible();
        expect(proof.authenticatedHome()).toBe(true);
        expect(denied).toBe(false);
      });
      return { startedAsGuest: true, operatorAssisted: true, registeredHome: true, logoutVisible: true };
    } finally { proof.stop(); }
  } finally { await context.close(); }
}
