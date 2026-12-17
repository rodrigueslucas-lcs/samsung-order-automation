import { expect, test } from '@playwright/test';
import ProductPage from '../../pages/ProductPage';
import CartPage from '../../pages/CartPage';
import business from '../../utils/eppBusinessAssertions.cjs';
import choice from '../../utils/qstPdpChoice.cjs';
import readback from '../../utils/productCartReadback.cjs';
import { withDstGuestScenario } from './dstGuestRewards';

// PLP is the entry path in these two Zephyr cases. The approved S2 entry is
// the direct product URL. Filtering/listing cases still use their own PLP.
export async function runDstBcVariant(browser, info, market, id) {
  if ({ PE: 'SAM-25060', CL: 'SAM-24789' }[market] !== id) throw Error('DST_BC_SCOPE_MISMATCH');
  await withDstGuestScenario(browser, info, market, id, async (page, config) => {
    const { baseUrl, pdpUrl, sku, cartUrl, environment } = config;
    const scoped = { ...config, rootUrl: baseUrl };
    const direct = environment === 'S2';
    const source = direct ? business.assertStoreRoute(pdpUrl, scoped, /^p\//)
      : choice.listing(scoped, process.env['DST_' + market + '_PLP_URL']);
    if (!direct) scoped.plpUrl = source;
    await test.step(direct ? 'Open S2 PDP directly (approved listing entry adaptation)' : 'Open the market listing', async () => {
      await page.goto(source.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      // Angular may still be bootstrapping after DOMContentLoaded on STG2.
      if (direct) {
        await expect(page.getByRole('main').getByText(sku, { exact: true }).filter({ visible: true }).first())
          .toBeVisible({ timeout: 60000 });
      }
      await choice.chooseListedVariant(page, scoped);
    });
    const product = new ProductPage(page, {
      sku, pdpUrl: pdpUrl.href, cartUrl: cartUrl.href, setupUrl: null, reuseLoadedPdp: true,
      ...(market === 'PE' ? { cartReadback: (target, options) => readback.readProductCartSku(target, { ...options, market }) } : {}),
    });
    await test.step('Check the selected colour and current price, then add the variant', async () => {
      await product.addConfiguredPdpToCart({ waitForCartMutation: true, configureProduct: async () => {
        const main = page.getByRole('main');
        const colour = main.locator('.product-variant app-variant-color button.selected').filter({ visible: true });
        await expect(colour).toHaveAttribute('data-modelcode', sku);
        const swatch = colour.locator('xpath=ancestor::*[@data-an-la][1]');
        await expect(swatch).toHaveAttribute('data-an-la', /^color:\s*\S+/i);
        const price = main.locator('app-product-pricing .product-pricing-wrapper h1').filter({ visible: true }).first();
        await expect(price).toHaveText(market === 'PE' ? /^\s*S\/\s*[\d,]+\.\d{2}\s*$/ : /^\s*\$\s*[\d.]+\s*$/);
        const amount = Number((await price.innerText()).replace(market === 'PE' ? /[^\d.]/g : /\D/g, ''));
        expect(amount).toBeGreaterThan(0);
        expect(Number(await colour.getAttribute('data-modelprice'))).toBe(amount);
        await info.attach('pdp-variant', { contentType: 'application/json', body: JSON.stringify({
          id, market, environment, direct, sku, colour: await swatch.getAttribute('data-an-la'), amount,
        }) });
      } });
    });
    await test.step('Prove the same SKU on the storefront cart', async () => {
      business.assertStoreRoute(page.url(), scoped, /^cart\/?$/);
      const cart = new CartPage(page, { sku, cartUrl: cartUrl.href, productNamePattern: null });
      await cart.validateProductInCart();
    });
  });
}
