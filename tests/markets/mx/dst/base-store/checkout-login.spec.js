import { test, expect } from '@playwright/test';
import { verifyDstGuestIdentity } from '../../../../../flows/smb/dstGuestRewards';
import { prepareMxQstCart } from '../../qst/base-store/mxQstFlows';
import mx from '../../../../../utils/mxConfig';
import pilot from '../../../../../utils/dstPilot.cjs';
import policy from '../../../../../utils/dstMxCheckoutLogin.cjs';
import evidence from '../../../../../reporting/evidence/evidenceContext';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

test('SAM-24987 @dst @mx @base-store @p2 - Login from Checkout page', async ({ browser }, info) => {
  test.setTimeout(420000);
  const cfg = mx.getMxConfig({ ...process.env, MX_QST_SKU: process.env.MX_QST_SKU || 'SM-S936BDBMLTM' });
  if (cfg.environment !== 'S2' || cfg.baseUrl.href !== policy.origin + '/mx/' ||
      cfg.pdpUrl.href !== cfg.baseUrl.href + 'p/' + cfg.sku || process.env.TEST_MARKET !== 'MX' ||
      process.env.TEST_SUITE !== 'DST' || process.env.TEST_STORE !== 'BASE_STORE' ||
      process.env.ALLOW_PAYMENT_SUBMIT === '1' || process.env.ALLOW_ORDER_SUBMIT === '1') {
    throw Error('MX_DST_LOGIN_S2_ONLY');
  }
  if (process.env.BROWSER_MODE !== 'headed') throw Error('BLOCKED: MX_CHECKOUT_INTERACTIVE_LOGIN_REQUIRES_HEADED');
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
    await verifyDstGuestIdentity(page, cfg, 'MX');
    const cart = await prepareMxQstCart(page, cfg);
    await cart.validateProductInCart();
    await cart.proceedToCheckout();
    await expect(page).toHaveURL(url => url.origin === policy.origin && /^\/mx\/guestlogin\/checkout\/?$/.test(url.pathname));
    const main = page.getByRole('main');
    const name = /^Iniciar sesi[oó]n$/i;
    const login = main.getByRole('button', { name }).or(main.getByRole('link', { name })).filter({ visible: true });
    await expect(login).toBeVisible({ timeout: 30000 });
    await info.attach('MX checkout login', { body: await login.screenshot(), contentType: 'image/png' });
    let authenticated = false;
    let currentRead = 0;
    let accountReached = false;
    page.on('framenavigated', frame => {
      if (frame !== page.mainFrame()) return;
      const url = new URL(frame.url());
      if (url.origin === 'https://account.samsung.com' && url.pathname.startsWith('/iam/')) accountReached = true;
    });
    page.on('response', async response => {
      const url = new URL(response.url());
      if (!accountReached || response.request().method() !== 'GET' || !url.pathname.endsWith('/users/current')) return;
      const read = ++currentRead;
      authenticated = false;
      const user = response.status() === 200 ? await response.json().catch(() => null) : null;
      if (read === currentRead) authenticated = policy.accountResponse(url, user);
    });
    await login.click();
    await expect.poll(() => accountReached, { timeout: 60000, message: 'Samsung Account login reached' }).toBe(true);
    const { operatorAssisted } = await policy.signInAtCheckout(page);
    await expect.poll(() => policy.checkout(new URL(page.url())), { timeout: 180000, message: 'Return to MX checkout' }).toBe(true);
    await expect.poll(() => authenticated, { timeout: 30000, message: 'MX registered user readback after login' }).toBe(true);
    const title = main.getByText(/^(?:Resumen de tu (?:orden|pedido)|M[eé]todo de Entrega|Informaci[oó]n de contacto)$/i).first();
    await expect(title).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(policy.checkout);
    expect(denied).toEqual([]);
    await info.attach('MX authenticated checkout', { body: await title.screenshot(), contentType: 'image/png' });
    evidence.recordBusinessEvidence(info, { zephyrId: 'SAM-24987', market: 'MX', store: 'BASE_STORE', suite: 'DST',
      environment: 'S2', startedAsGuest: true, registeredCheckout: true, operatorAssisted });
  } finally {
    await context.close();
  }
});
