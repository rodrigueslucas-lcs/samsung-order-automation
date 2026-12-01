import { expect } from '@playwright/test';
import business from '../../utils/eppBusinessAssertions.cjs';
import ProductPage from '../../pages/ProductPage';
import CartPage from '../../pages/CartPage';
import { addConfiguredEppProduct } from '../eppStorefront';

export function catalogConfiguration(config, entry, env = process.env) {
  const rootUrl = entry.store === 'EPP' ? config.rootUrl : config.baseUrl;
  const raw = entry.store === 'EPP' ? config.plpUrl : env[`DST_${entry.market}_PLP_URL`];
  if (!raw) throw new Error(`DST_CATALOG_DATA_REQUIRED: configure an approved ${entry.market} ${entry.store} PLP containing the existing product fixture.`);
  const plpUrl = new URL(raw, rootUrl);
  if (plpUrl.protocol !== 'https:' || plpUrl.origin !== rootUrl.origin || !plpUrl.pathname.startsWith(rootUrl.pathname) || plpUrl.username || plpUrl.password) throw new Error('DST_CATALOG_SCOPE_MISMATCH');
  if (!config.pdpUrl || !config.sku) throw new Error('DST_CATALOG_CONFIGURED_PRODUCT_REQUIRED');
  return { ...config, market: entry.market, rootUrl, plpUrl };
}

export async function runCatalogCase(page, config, entry) {
  const scoped = catalogConfiguration(config, entry);
  await page.goto(scoped.plpUrl.href, { waitUntil: 'domcontentloaded' });
  business.assertStoreRoute(page.url(), scoped);
  if (entry.kind === 'facets') return business.proveFilterEffect(page, scoped);
  if (entry.kind !== 'pdp-add') throw new Error('DST_UNKNOWN_CATALOG_SCENARIO');
  await business.chooseConfiguredPdpFromPlp(page, scoped);
  const variant = await business.provePdpVariantSelection(page, scoped);
  if (variant.beforeSku !== scoped.sku || typeof variant.sku !== 'string' || !variant.sku || variant.sku === variant.beforeSku) throw new Error('DST_CATALOG_VARIANT_NOT_PROVEN');
  const pdpUrl = business.assertStoreRoute(page.url(), scoped, /^p\//);
  if (decodeURIComponent(pdpUrl.pathname.split('/').at(-1)) !== variant.sku) throw new Error('DST_CATALOG_VARIANT_ROUTE_MISMATCH');
  const selected = { ...scoped, sku: variant.sku, pdpUrl };
  let cart;
  if (entry.store === 'EPP') cart = await addConfiguredEppProduct(page, selected);
  else {
    const product = new ProductPage(page, { setupUrl: null, sku: selected.sku, pdpUrl: pdpUrl.href, cartUrl: selected.cartUrl.href, reuseLoadedPdp: true });
    await product.addConfiguredPdpToCart({ waitForCartMutation: true });
    cart = new CartPage(page, { cartUrl: selected.cartUrl.href, sku: selected.sku, productNamePattern: null,
      ...business.getEppCartTextPatterns(entry.market), currencyPattern: entry.market === 'PE' ? /S\/\s*[\d,.]+/ : /\$\s*[\d,.]+/ });
  }
  business.assertStoreRoute(page.url(), scoped, /^cart\/?$/);
  expect(cart.sku, 'Cart must contain the variant selected on the PDP, not the original default').toBe(variant.sku);
  await cart.validateProductInCart();
}
