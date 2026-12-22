import { expect, test } from '@playwright/test';
import account from '../../utils/authAccountLogin.cjs';
import qr from '../../utils/authAccountQr.cjs';
import second from '../../utils/dstSecondIdentity.cjs';
import storefront from '../../utils/authStorefrontReady.cjs';
import desktop from '../../utils/desktopViewport.cjs';
import ProductPage from '../../pages/ProductPage';
import CartPage from '../../pages/CartPage';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runCartLogout(browser, info, contract, config, identities) {
  const { market, slug, id, api, root, normalize } = contract;
  const mxQst = market === 'MX' && contract.suite === 'QST';
  const menu = page => storefront.openAuthProfile(page, { market: slug, prepareWindow: async () => {} });

  function nativeRead(page, path) {
    return page.waitForResponse(response => {
      const url = new URL(response.url());
      return response.request().method() === 'GET' && response.request().frame() === page.mainFrame() &&
        url.origin + url.pathname === api + path;
    }, { timeout: 60000 });
  }

  async function signIn(page, identity, slot, guard, check) {
    const [guest] = await Promise.all([
      nativeRead(page, ''),
      page.goto(root, { waitUntil: 'domcontentloaded', timeout: 60000 }),
    ]);
    await expect(page).toHaveURL(root);
    if (guest.status() !== 200 || (await guest.json()).uid !== 'anonymous') {
      throw Error(market + '_CART_SWITCH_SIGNED_OUT_IDENTITY_REQUIRED');
    }
    const actions = await menu(page);
    expect(actions.state).toBe('signed-out');
    check();
    guard.startLogin();
    try {
      await actions.login.click();
      await expect.poll(() => new URL(page.url()).origin === contract.account,
        { timeout: 60000, message: 'The Samsung Account sign-in screen is required' }).toBe(true);
      const field = page.locator('input#account, input[type="email"], input[name="email"], #iptLgnPlnID')
        .filter({ visible: true }).first();
      await field.waitFor({ state: 'visible', timeout: 60000 });
      if (slot === 'SECOND' && ['PE', 'CL'].includes(market) && !identity.password) {
        await qr.openSecondAccountQr(page, { slot: 'second' });
      } else if (!identity.password || (slot === 'SECOND' && !['PE', 'CL'].includes(market))) {
        console.log('[' + market + '] Complete the ' + slot + ' sign-in in the temporary window.');
      } else {
        await account.completeAccountLogin(page, {
          market: slug, hostname: 'stg2.shop.samsung.com', credentials: identity,
          privateTestInput: true, timeout: 240000, log(message) {
            if (/CAPTCHA|MFA|manual verification/i.test(message)) console.log('[' + market + '] Verification requested for ' + slot);
          },
        });
      }
      await page.waitForURL(root, { timeout: 240000 });
    } catch {
      throw Error('BLOCKED: ' + market + '_CART_SWITCH_SIGN_IN_INCOMPLETE_NO_RETRY');
    }
    guard.finishLogin();
    check();
  }

  async function readCart(page, config) {
    const [user, cart] = await Promise.all([
      nativeRead(page, ''), nativeRead(page, '/carts/current'),
      page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
    ]);
    await expect(page).toHaveURL(config.cartUrl.href);
    if (user.status() !== 200 || cart.status() !== 200) throw Error(market + '_CART_SWITCH_NATIVE_READ_REQUIRED');
    return { user: await user.json(), cart: await cart.json() };
  }

  async function verifyCart(page, config, email, guard, check, previous) {
    const before = await readCart(page, config);
    contract.requireEmpty(before, email, previous);
    const main = page.getByRole('main');
    // CL and PE can render an empty localized heading. The native cart
    // already proves zero items and zero value for this specific identity.
    await expect(main).toBeVisible({ timeout: 30000 });
    if (mxQst) {
      await expect(main.getByText(/carrito.*vac[ií]o|no hay productos/i).first()).toBeVisible({ timeout: 30000 });
    }
    await expect(main.getByText(config.sku, { exact: true })).toHaveCount(0);
    check();
    if (!mxQst) guard.verifiedEmptyCart();
    const product = new ProductPage(page, {
      sku: config.sku, pdpUrl: config.pdpUrl.href, cartUrl: config.cartUrl.href, setupUrl: null,
    });
    await product.addConfiguredPdpToCart({
      waitForCartMutation: true,
      async onProductReady() {
        await expect(page).toHaveURL(config.pdpUrl.href);
        await expect(main.getByText(config.sku, { exact: true }).first()).toBeVisible({ timeout: 60000 });
        check();
        guard.armCart(before.cart.code);
      },
    });
    guard.verifyAdded();
    const after = await readCart(page, config);
    const proof = contract.requireAdded(before, after, email, config.sku);
    await expect(main.getByText(config.sku, { exact: true }).first()).toBeVisible({ timeout: 30000 });
    check();
    return { proof, user: after.user };
  }

  async function verifyCheckout(page, config, user, expected) {
    const cart = new CartPage(page, { sku: config.sku, cartUrl: config.cartUrl.href,
      ...(mxQst ? { checkoutButtonPattern: /Finalizar Compra/i } : {}) });
    await cart.proceedToAuthenticatedCheckout();
    const checkout = root + 'checkout/one';
    await expect(page).toHaveURL(url => url.origin + url.pathname === checkout &&
      /^CHECKOUT_STEP_(CONTACT_INFO|DELIVERY)$/.test(url.searchParams.get('step')), { timeout: 60000 });
    if (new URL(page.url()).searchParams.get('step') === 'CHECKOUT_STEP_DELIVERY') {
      await page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"] a.actions__edit')
        .filter({ hasText: /Editar/i, visible: true }).click();
    }
    await expect(page).toHaveURL(url => url.origin + url.pathname === checkout &&
      url.searchParams.get('step') === 'CHECKOUT_STEP_CONTACT_INFO');
    const fields = ['email', 'firstName', 'lastName'].filter(key => key === 'email' || normalize(user[key]));
    const controls = fields.map(key => page.locator('input[name="' + key + '"], input[formcontrolname="' + key + '"]')
      .filter({ visible: true }));
    for (const field of controls) await expect(field).toHaveCount(1);
    await expect.poll(async () => {
      const values = await Promise.all(controls.map(field => field.inputValue()));
      return contract.contactMatches(user, expected, Object.fromEntries(fields.map((name, i) => [name, values[i]])));
    }, { timeout: 30000, message: 'Checkout must match the incoming account details' }).toBe(true);
  }

  contract.assertRun(config, info);
  const { outgoing: configured, incoming } = await identities();
  const outgoing = ['CL', 'PE'].includes(market)
    ? await second.sharedSecond(market, configured)
    : configured.email ? configured : { email: await second.fromQr(market) };
  contract.requirePair(outgoing.email, incoming.email);
  // Never import a saved session or log out the keep-alive primary. Only
  // SECOND signs out. FIRST enters the same temporary context afterwards.
  const context = await browser.newContext({
    ...desktop.desktopOptions({ width: 1440, height: 900 }),
    storageState: { cookies: [], origins: [] }, serviceWorkers: 'block',
  });
  const guard = contract.guard(config.sku);
  let denied = false;
  const check = () => { if (denied) throw Error(market + '_CART_SWITCH_REQUEST_DENIED'); };
  try {
    await context.route('**/*', route => {
      const request = route.request();
      if (!denied && contract.optionalBackground(request)) return route.abort('blockedbyclient');
      if (!denied && guard.allow(request)) return route.fallback();
      if (!denied) {
        const url = new URL(request.url());
        const safePath = url.pathname.split('/').map(part =>
          /^(?:tokocommercewebservices|v2|cl|pe|mx|login|return|users|current|carts|entries|logout|checkout|profile|addresses|anonymous|merge|validate|cart|refresh|recalculate|update|consents|wishlists|checkAccess)$/i.test(part) ? part : '_').join('/');
        console.log('[cart-switch] Denied', request.method(), url.hostname, safePath, request.resourceType());
      }
      denied = true;
      return route.abort('blockedbyclient');
    });
    const page = await context.newPage();
    await page.goto(config.setupUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await expect(page.getByText(/You can access pages now/i).first()).toBeVisible({ timeout: 30000 });
    const { proof: previous } = await test.step('Sign in with SECOND and verify an empty cart before adding one paid item', async () => {
      await signIn(page, outgoing, 'SECOND', guard, check);
      return verifyCart(page, config, outgoing.email, guard, check);
    });
    await test.step('Sign out of the newly authenticated SECOND account from the cart', async () => {
      const actions = await menu(page);
      expect(actions.state).toBe('authenticated');
      check();
      guard.startLogout();
      const [response] = await Promise.all([
        page.waitForResponse(r => {
          const url = new URL(r.url());
          return r.request().method() === 'GET' && r.request().frame() === page.mainFrame() &&
            url.origin + url.pathname === root + 'logout';
        }, { timeout: 60000 }),
        actions.logout.click(),
      ]);
      if (![200, 302, 303, 307, 308].includes(response.status()) || await response.finished()) {
        throw Error(market + '_CART_SWITCH_LOGOUT_UNPROVEN_NO_RETRY');
      }
      await page.waitForURL(root, { timeout: 60000 });
      guard.finishLogout();
      check();
      if (mxQst) {
        const guest = await readCart(page, config);
        contract.requireSignedOut(guest, previous);
        const main = page.getByRole('main');
        await expect(main.getByText(/carrito.*vac[ií]o|no hay productos/i).first()).toBeVisible({ timeout: 30000 });
        await expect(main.getByText(config.sku, { exact: true })).toHaveCount(0);
        check();
      }
    });
    await test.step('Verify anonymous state, sign in with FIRST and check its independent cart and contact', async () => {
      await signIn(page, incoming, 'FIRST', guard, check);
      const { user } = await verifyCart(page, config, incoming.email, guard, check, previous);
      await verifyCheckout(page, config, user, incoming.email);
      check();
    });
    evidence.recordBusinessEvidence(info, { zephyrId: id, market, store: 'BASE_STORE', suite: contract.suite,
      ...(mxQst ? { loginMode: 'interactive', signedOutCartEmpty: true, distinctAuthenticatedIdentities: true,
        secondAccountInheritedFirstCart: false, secondAccountCheckoutSku: config.sku } : {}),
      environment: 'S2', distinctAccounts: true, cartClearedAfterLogout: true, checkoutIdentityMatched: true });
  } finally {
    await context.close();
  }
}
