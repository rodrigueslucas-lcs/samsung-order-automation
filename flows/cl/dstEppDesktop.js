import desktopViewport from '../../utils/desktopViewport.cjs';
import { expect } from '@playwright/test';
import { dstEppConfiguration, withDstEpp } from '../smb/dstEppContext';
import { openEppStore } from '../eppStorefront';
import { completeClEppCheckout } from '../eppClCheckout';
import { completeClRegisteredContact } from './paymentFlows';
import CartPage from '../../pages/CartPage';
import business from '../../utils/eppBusinessAssertions.cjs';
import runtime from '../../utils/eppRuntimeData.cjs';
import listing from '../../utils/eppFilterListing.cjs';
import { measure } from '../smb/dstEppDesktop';
import desktop from '../../utils/clDstEppDesktop.cjs';
import cartPolicy from './paymentCart.cjs';
import receipt from '../../utils/clDstEppReceipt.cjs';

async function readCart(page, config) {
  const target = cartPolicy.validateClPaymentCartTarget({ ...config, storefront: config });
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return r.request().method() === 'GET' && url.origin + url.pathname === target;
    }, { timeout: 60000 }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' }),
  ]);
  if (!response.ok()) throw Error('BLOCKED: CL_EPP_DESKTOP_CART_UNAVAILABLE');
  return response.json();
}

export async function runClEppDesktop(browser, info) {
  desktop.assertScope(dstEppConfiguration('CL'), info);
  await withDstEpp(browser, info, 'CL', 'SAM-24850', async ({ page, config, addCart }) => {
    desktop.assertScope(config, info);
    await desktopViewport.setDesktopViewport(page, { width: 1440, height: 900 });
    const rows = [];
    const observe = stage => measure(page, config, info, rows, stage);
    if (page.url() !== config.rootUrl.href) await openEppStore(page, { ...config, entryUrl: config.rootUrl });
    business.assertStoreRoute(page.url(), config, /^$/);
    await observe('home');
    let plp = config.plpUrl || await listing.discover(page, config, info);
    if (!plp) {
      await openEppStore(page, { ...config, entryUrl: config.pdpUrl });
      plp = await listing.discover(page, config, info);
    }
    if (!plp) throw Error('BLOCKED: CL_EPP_DESKTOP_PROGRAMME_PLP_REQUIRED');
    await openEppStore(page, { ...config, entryUrl: plp });
    await expect(page.locator('.product-card, cx-product-list-item, cx-product-grid-item, [data-component="product-card"]')
      .filter({ visible: true }).first()).toBeVisible({ timeout: 45000 });
    await observe('plp');
    await openEppStore(page, { ...config, entryUrl: config.pdpUrl });
    await expect(page).toHaveURL(config.pdpUrl.href);
    await expect(page.getByRole('main').getByRole('button', { name: /Agregar al (?:carro|carrito)|Add to cart/i })
      .filter({ visible: true }).first()).toBeVisible({ timeout: 45000 });
    await observe('pdp');
    // Reuse only a proven single configured SKU. Never clear a foreign cart.
    const before = await readCart(page, config);
    let cart;
    if (before.entries?.length === 0) {
      const code = receipt.assertCart(before);
      cart = await addCart();
      receipt.assertCart(await readCart(page, config), config.sku, code);
    } else {
      receipt.assertCart(before, config.sku);
      cart = new CartPage(page, { cartUrl: config.cartUrl.href, storefront: config, sku: config.sku,
        productNamePattern: null, currencyPattern: /\$\s*[\d.,]+/, checkoutButtonPattern: /^Continuar$|^Finalizar Compra$|^Checkout$/i });
    }
    await cart.validateProductInCart();
    await observe('cart');
    await cart.proceedToAuthenticatedCheckout();
    await business.proveCheckout(page, config);
    const contact = page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"]');
    if (/CHECKOUT_STEP_DELIVERY/.test(page.url())) {
      await contact.locator('a.actions__edit').filter({ hasText: /Editar/i, visible: true }).click();
    }
    await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/);
    await expect(contact.locator('input[name="firstName"]:visible').first()).toBeVisible();
    await observe('contact');
    const customer = runtime.getEppContact(config);
    if (!customer) throw Error('BLOCKED: CL_EPP_DESKTOP_CONTACT_REQUIRED');
    await completeClRegisteredContact(page, customer);
    await expect(page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]')).toBeVisible();
    await observe('delivery');
    const blocker = await completeClEppCheckout(page, config);
    if (blocker) throw Error('BLOCKED: ' + blocker.reason);
    await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
    await expect(page.locator('[data-activestepname="CHECKOUT_STEP_PAYMENT"]')).toBeVisible();
    await observe('payment');
    desktop.validateJourney(rows);
  }, { preservePromotionalCart: true });
}
