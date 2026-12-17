import { expect, test } from '@playwright/test';
import { addConfiguredProductToClCart } from './qstFlows';
import services from '../smb/cartServices.cjs';
import presentation from '../smb/cartPresentation';
import evidence from '../../reporting/evidence/evidenceContext';
import contract from '../../utils/clCartAddons.cjs';

export async function verifyClCartAddon(page, config, info) {
  await test.step('Add one paid CL product and verify the guest cart', async () => {
    const cart = await addConfiguredProductToClCart(page, config);
    await cart.validateProductInCart();
    contract.verifyAddonLines(await services.readServiceCart(page, config), config.sku);
    await expect(page.getByRole('main').getByText(config.sku, { exact: true })).toBeVisible({ timeout: 30000 });
  });
  const sku = await test.step('Choose a distinct SKU under Products purchased together and add it once', async () => {
    // CL also renders a generic recommendations carousel at this position.
    // Its buttons and card markup are identical, so require the specific title.
    const carousels = page.locator('app-product-recommendation-v2');
    const heading = page.getByRole('heading', { name: contract.together });
    const section = carousels.filter({ has: heading });
    await page.locator('footer').last().scrollIntoViewIfNeeded({ timeout: 30000 });
    await expect(carousels.getByRole('heading').filter({ visible: true }).first()).toBeVisible({ timeout: 30000 });
    await info.attach('CL cart recommendation headings', {
      body: JSON.stringify(await carousels.getByRole('heading').allTextContents()),
      contentType: 'application/json',
    });
    await info.attach('CL cart recommendations', {
      body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
      contentType: 'image/png',
    });
    await expect(section, 'CL requires Products purchased together on Cart').toHaveCount(1, { timeout: 15000 });
    const selector = 'button[data-an-la="add to cart"]:enabled';
    const card = section.locator('app-product-v2').filter({ visible: true })
      .filter({ has: page.locator(selector) }).first();
    await expect(card).toBeVisible();
    const link = card.locator('a[data-an-la="display name click"]');
    const selected = contract.addonSku(await link.getAttribute('href'), config.sku);
    const [added] = await Promise.all([
      page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === 'POST' &&
          url.origin === 'https://' + config.environment.toLowerCase() + '-smb-api-cdn.ecom-stg.samsung.com' &&
          /^\/tokocommercewebservices\/v2\/cl\/users\/current\/carts\/[^/]+\/entries\/?$/.test(url.pathname);
      }, { timeout: 30000 }),
      card.locator(selector).click(),
    ]);
    if (!added.ok() || await added.finished()) throw Error('CL_CART_ADDON_WRITE_FAILED');
    return selected;
  });
  await test.step('Verify both cart lines after reload and match each native quantity', async () => {
    const after = await services.readServiceCart(page, config);
    contract.verifyAddonLines(after, config.sku, sku);
    for (const code of [config.sku, sku]) {
      const row = await presentation.findCartItemBySku(page, code);
      await expect(row.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
    }
    evidence.recordBusinessEvidence(info, {
      market: 'CL', store: 'BASE_STORE', suite: 'DST', zephyrId: 'SAM-24799',
      identity: 'guest', source: config.sku, addon: sku, quantity: 1, currency: 'CLP',
    });
  });
}
