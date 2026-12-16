import { test } from '@playwright/test';
import ProductPage from '../../pages/ProductPage';
import CartPage from '../../pages/CartPage';
import storefront from './storefrontAccess';
import business from '../../utils/eppBusinessAssertions.cjs';
import choice from '../../utils/qstPdpChoice.cjs';
import readback from '../../utils/productCartReadback.cjs';

export async function addListedVariantToCart(page, config) {
  const { market, environment, baseUrl, setupUrl, sku, cartUrl } = config;
  const host = { S1: 'https://stg.shop.samsung.com', S2: 'https://stg2.shop.samsung.com' }[environment];
  if (!['PE', 'CL'].includes(market) || baseUrl.origin !== host || cartUrl.origin !== host) {
    throw new Error('QST_PDP_STAGING_SCOPE_REQUIRED');
  }
  const rootUrl = new URL(`/${market.toLowerCase()}/`, host);
  const scoped = { ...config, rootUrl };
  scoped.plpUrl = choice.listing(scoped, process.env[`${market}_QST_PLP_URL`]);
  const pdp = await test.step('Open the product listing and choose the configured PDP variant', async () => {
    await storefront.openStorefront(page, { baseUrl: scoped.plpUrl, setupUrl, expectedMarket: market });
    return choice.chooseListedVariant(page, scoped);
  });
  await test.step('Add the selected variant and verify its SKU in the cart', async () => {
    const product = new ProductPage(page, {
      setupUrl: null, sku, pdpUrl: pdp.href, cartUrl: cartUrl.href, reuseLoadedPdp: true,
      ...(market === 'PE' ? { cartReadback: (target, options) => readback.readProductCartSku(target, { ...options, market }) } : {}),
    });
    await product.addConfiguredPdpToCart({ waitForCartMutation: true });
    business.assertStoreRoute(page.url(), scoped, /^cart\/?$/);
    const cart = new CartPage(page, { sku, cartUrl: cartUrl.href, productNamePattern: null });
    await cart.validateProductInCart();
  });
}
