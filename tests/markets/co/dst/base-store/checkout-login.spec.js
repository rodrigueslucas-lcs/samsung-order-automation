import { test, expect } from '@playwright/test';
import { verifyDstGuestIdentity } from '../../../../../flows/smb/dstGuestRewards';
import { addConfiguredProductToCoCart } from '../../qst/base-store/coQstFlows';
import co from '../../../../../config/markets/co';
import pilot from '../../../../../utils/dstPilot.cjs';
import policy from '../../../../../utils/dstCoCheckoutLogin.cjs';
import evidence from '../../../../../reporting/evidence/evidenceContext';

// The operator enters credentials directly in Samsung Account. Capture only the two storefront controls.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('SAM-24897 @dst @co @base-store @p2 - Login from Checkout page', async ({ browser }, info) => {
  test.setTimeout(420000);
  const cfg = co.getCoQstConfig();
  policy.assertInteractiveRun(cfg, process.env);
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
  try {
    const denied = [];
    await context.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== 'https://account.samsung.com' && pilot.isFinancialSubmission(req.method(), req.url())) {
        denied.push('financial');
        return route.abort('blockedbyclient');
      }
      return route.fallback();
    });
    const page = await context.newPage();
    await verifyDstGuestIdentity(page, cfg, 'CO');
    const cart = await addConfiguredProductToCoCart(page, cfg);
    await cart.validateProductInCart();
    await cart.proceedToCheckout();
    await expect(page).toHaveURL(url => url.origin === policy.origin && /^\/co\/guestlogin\/checkout\/?$/.test(url.pathname));
    const login = page.locator('button[data-an-tr="account-login"]').filter({ hasText: /^\s*Iniciar sesi[oó]n\s*$/i, visible: true });
    await expect(login).toBeVisible({ timeout: 30000 });
    await info.attach('CO checkout login', { body: await login.screenshot(), contentType: 'image/png' });

    let accountReached = false;
    let registered = false;
    let currentRead = 0;
    page.on('framenavigated', frame => {
      if (frame !== page.mainFrame()) return;
      const url = new URL(frame.url());
      if (url.origin === 'https://account.samsung.com' && url.pathname.startsWith('/iam/')) accountReached = true;
    });
    page.on('response', async response => {
      if (!accountReached || response.request().method() !== 'GET' || !policy.accountEndpoint(new URL(response.url()))) return;
      const read = ++currentRead;
      registered = false;
      const data = response.status() === 200 ? await response.json().catch(() => null) : null;
      if (read === currentRead) registered = policy.isRegistered(data);
    });
    await login.click();
    await expect.poll(() => accountReached, { timeout: 60000, message: 'Samsung Account login reached' }).toBe(true);
    console.log('[CO checkout] Complete Samsung Account sign-in in this window. Do not place an order.');
    await expect.poll(() => policy.checkout(new URL(page.url())), { timeout: 180000, message: 'Return to CO checkout' }).toBe(true);
    const title = page.locator('.checkout-steps__title-heading:visible').filter({ hasText: /Detalles del cliente|Opciones de entrega/i }).first();
    await expect(title).toBeVisible({ timeout: 30000 });
    await expect.poll(() => registered, { timeout: 30000, message: 'Authenticated CO identity after sign-in' }).toBe(true);
    await expect(page).toHaveURL(policy.checkout);
    expect(denied).toEqual([]);
    await info.attach('CO authenticated checkout', { body: await title.screenshot(), contentType: 'image/png' });
    evidence.recordBusinessEvidence(info, { zephyrId: 'SAM-24897', market: 'CO', store: 'BASE_STORE', suite: 'DST',
      environment: 'S2', startedAsGuest: true, registeredCheckout: true, operatorAssisted: true });
  } finally {
    await context.close();
  }
});
