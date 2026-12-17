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
  const direct = { CO: 'SAM-24881', MX: 'SAM-24970' }[entry.market] === entry.id &&
    entry.kind === 'pdp-add' && entry.store === 'BASE_STORE' &&
    entry.market === (config.market || config.country) && config.environment === 'S2';
  const scoped = direct ? { ...config, market: entry.market, rootUrl: config.baseUrl } : catalogConfiguration(config, entry);
  if (direct) {
    const url = business.assertStoreRoute(scoped.pdpUrl, scoped, /^p\//);
    await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await expect(page.getByRole('main').getByText(scoped.sku, { exact: true }).first()).toBeVisible({ timeout: 60000 });
  } else {
    await page.goto(scoped.plpUrl.href, { waitUntil: 'domcontentloaded' });
    business.assertStoreRoute(page.url(), scoped);
    if (entry.kind === 'facets') return business.proveFilterEffect(page, scoped);
    if (entry.kind !== 'pdp-add') throw new Error('DST_UNKNOWN_CATALOG_SCENARIO');
    await business.chooseConfiguredPdpFromPlp(page, scoped);
  }
  return addChangedVariant(page, scoped, entry, direct);
}

export async function addChangedVariant(page, scoped, entry, direct, inspectSelection) {
  let variant;
  if (direct && scoped.variantSku) {
    const sku = scoped.variantSku;
    const option = page.locator(`main .product-variant button[data-an-sc="card-product-option"][data-modelcode="${sku}"]`)
      .filter({ visible: true });
    await expect(option).toHaveCount(1);
    await expect(option).not.toHaveClass(/\bselected\b/);
    await option.click();
    await expect(page.getByRole('main').getByText(sku, { exact: true }).first()).toBeVisible({ timeout: 30000 });
    await expect(option).toHaveClass(/\bselected\b/);
    variant = { beforeSku: scoped.sku, sku };
  } else {
    variant = await business.provePdpVariantSelection(page, scoped);
  }
  if (variant.beforeSku !== scoped.sku || typeof variant.sku !== 'string' || !variant.sku || variant.sku === variant.beforeSku) throw new Error('DST_CATALOG_VARIANT_NOT_PROVEN');
  const pdpUrl = business.assertStoreRoute(page.url(), scoped, /^p\//);
  if (decodeURIComponent(pdpUrl.pathname.split('/').at(-1)) !== variant.sku) throw new Error('DST_CATALOG_VARIANT_ROUTE_MISMATCH');
  const selected = { ...scoped, sku: variant.sku, pdpUrl };
  if (inspectSelection) await inspectSelection(selected);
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
