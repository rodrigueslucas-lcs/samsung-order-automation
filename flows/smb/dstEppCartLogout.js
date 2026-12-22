import { expect, test } from '@playwright/test';
import { dstEppConfiguration } from './dstEppContext';
import { addConfiguredEppProduct, bootstrapEppAccess } from '../eppStorefront';
import contracts from '../../utils/dstEppCartLogout.cjs';
import secondAccount from '../../utils/dstSecondIdentity.cjs';
import account from '../../utils/authAccountLogin.cjs';
import access from '../../utils/eppAccessState.cjs';
import storefront from '../../utils/authStorefrontReady.cjs';
import desktop from '../../utils/desktopViewport.cjs';
import session from '../../utils/eppSession.cjs';
import navigation from '../../utils/eppNavigationGuard.cjs';
import overlays from '../../utils/eppStorefrontOverlays.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runEppCartLogout(browser, info, market) {
  const contract = contracts.forMarket(market);
  const { api, id, login, normalize } = contract;
  const profile = page => storefront.openAuthProfile(page, { market: market.toLowerCase(), prepareWindow: async () => {} });

  async function signIn(page, config, credentials, check) {
    const proof = login.watchLogin(page, config, credentials.email);
    try {
      check();
      await page.goto(config.rootUrl.href, { waitUntil: 'commit', timeout: 60000 });
      const onAccount = () => new URL(page.url()).origin === 'https://account.samsung.com';
      const button = access.eppAccountLoginAction(page);
      await expect.poll(async () => onAccount() || await button.isVisible() ||
        await storefront.authProfileControl(page).isVisible(), { timeout: 45000 }).toBe(true);
      if (!onAccount()) {
        let action = button;
        if (!await button.isVisible()) {
          const menu = await profile(page);
          expect(menu.state).toBe('signed-out');
          action = menu.login;
        }
        check();
        if (!login.isProgramme(page.url())) throw Error(market + '_EPP_SWITCH_LOGIN_SCOPE');
        await action.click();
      }
      const field = page.locator('input#account, input[type="email"], input[name="email"], #iptLgnPlnID')
        .filter({ visible: true }).first();
      await expect.poll(async () => {
        proof.assertAllowed();
        return onAccount() && await field.isVisible();
      }, { timeout: 60000 }).toBe(true);
      proof.sawAccountForm();
      check();
      // SECOND exposes its expected email only. Never substitute FIRST's password.
      if (config.authSlot === 'second') {
        console.log('[' + market + ' EPP] Complete the outgoing SECOND sign-in in this temporary window.');
      } else {
        try {
          await account.completeAccountLogin(page, {
            market: market.toLowerCase(), hostname: config.rootUrl.hostname, credentials,
            privateTestInput: true, timeout: 240000, log() {},
          });
        } catch {
          throw Error('BLOCKED: ' + market + '_EPP_SWITCH_PRIMARY_LOGIN_INCOMPLETE_NO_RETRY');
        }
      }
      await expect.poll(async () => {
        check();
        proof.assertAllowed();
        return proof.accepted();
      }, { timeout: config.authSlot === 'second' ? 240000 : 60000,
        message: 'The expected account must return to the programme Home with entitlement' }).toBe(true);
    } finally {
      proof.stop();
    }
  }

  async function readCart(page, config) {
    const read = path => page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === 'GET' && response.request().frame() === page.mainFrame() &&
        url.origin + url.pathname === api + path;
    }, { timeout: 60000 });
    const [user, cart] = await Promise.all([
      read(''), read('/carts/current'),
      page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
    ]);
    await expect(page).toHaveURL(config.cartUrl.href);
    if (user.status() !== 200 || cart.status() !== 200) throw Error(market + '_EPP_SWITCH_READ_REQUIRED');
    return { user: await user.json(), cart: await cart.json() };
  }

  async function verifyCart(page, config, credentials, writes, check, previous) {
    const { user, cart } = await readCart(page, config);
    contract.requireEmpty(user, credentials.email, cart, previous);
    const main = page.getByRole('main');
    await expect(main.getByText(/carrito.*vac[ií]o|no hay productos/i).first()).toBeVisible({ timeout: 30000 });
    await expect(main.getByText(config.sku, { exact: true })).toHaveCount(0);
    check();
    writes.arm(cart.code);
    let product;
    try {
      product = await addConfiguredEppProduct(page, config, { normalizeQuantity: false });
    } finally {
      writes.stop();
    }
    check();
    const after = await readCart(page, config);
    contract.requireIdentity(after.user, credentials.email);
    if (normalize(after.user.uid) !== normalize(user.uid)) throw Error(market + '_EPP_SWITCH_IDENTITY_CHANGED');
    contract.assertSource(after.cart, config.sku, cart);
    await expect(main.getByText(config.sku, { exact: true }).first()).toBeVisible({ timeout: 30000 });
    return { uid: user.uid, code: cart.code, product };
  }

  const primary = dstEppConfiguration(market);
  contract.assertRun(primary, info);
  const second = { ...primary, authSlot: 'second' };
  let outgoing;
  try {
    outgoing = contracts.outgoingIdentity(primary, session);
  } catch (error) {
    if (error.eppReason !== 'EPP_SECOND_IDENTITY_NOT_PROVISIONED') throw error;
    outgoing = { email: await secondAccount.fromQr(market) };
  }
  const incoming = session.getPrimaryEppCredentials(primary);
  contract.requirePair(outgoing.email, incoming.email);
  // Keep both logins in this one new context. Loading an exported identity here
  // could sign out a live session or replay its state on the next navigation.
  const context = await browser.newContext({
    ...desktop.desktopOptions({ width: 1440, height: 1000 }),
    storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
  });
  const writes = contract.cartWrites(primary.sku);
  let guard, denied = false;
  const check = () => {
    if (denied || guard.lastBlocked()) throw Error(market + '_EPP_SWITCH_REQUEST_DENIED');
  };
  try {
    guard = await navigation.installEppNavigationGuard(context, primary);
    await context.route('**/*', route => {
      if (writes.allow(route.request())) return route.fallback();
      denied = true;
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    await guard.protectPage(page);
    await overlays.installEppOverlayDismissal(page, primary);
    await bootstrapEppAccess(page, primary);
    const previous = await test.step('Sign in as SECOND and verify one paid product in its empty cart', async () => {
      await signIn(page, second, outgoing, check);
      return verifyCart(page, second, outgoing, writes, check);
    });
    await test.step('Log out from the programme cart and verify the native sign-out response', async () => {
      const menu = await profile(page);
      expect(menu.state).toBe('authenticated');
      check();
      const [logout] = await Promise.all([
        page.waitForResponse(response => {
          const url = new URL(response.url());
          return response.request().method() === 'GET' && response.request().frame() === page.mainFrame() &&
            url.origin + url.pathname === primary.rootUrl.href + 'logout';
        }, { timeout: 60000 }),
        menu.logout.click(),
      ]);
      if (![200, 302, 303, 307, 308].includes(logout.status()) || await logout.finished()) {
        throw Error(market + '_EPP_SWITCH_LOGOUT_UNPROVEN_NO_RETRY');
      }
      check();
    });
    await test.step('Sign in as FIRST in the same context and prove its empty cart before adding a product', async () => {
      await signIn(page, primary, incoming, check);
      const { product } = await verifyCart(page, primary, incoming, writes, check, previous);
      await product.proceedToAuthenticatedCheckout();
      business.assertStoreRoute(page.url(), primary, /^checkout\//);
      const email = await business.waitForEppContactEmail(page, primary);
      await expect.poll(async () => normalize(await email.inputValue()) === normalize(incoming.email),
        { message: 'Checkout contact must match FIRST alone', timeout: 30000 }).toBe(true);
      business.assertStoreRoute(page.url(), primary, /^checkout\//);
      check();
    });
    evidence.recordBusinessEvidence(info, { zephyrId: id, market, suite: 'DST', store: 'EPP',
      environment: 'S2', distinctAccounts: true, cartClearedAfterLogout: true, checkoutIdentityMatched: true });
  } finally {
    try { await guard?.dispose(); } finally { await context.close(); }
  }
}
