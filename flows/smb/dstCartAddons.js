import { expect, test } from '@playwright/test';
import { addConfiguredProductToClCart } from '../cl/qstFlows';
import { addConfiguredProductToPeCart } from '../pe/storefrontCheckout';
import { addConfiguredProductToCoCart } from '../../tests/markets/co/qst/base-store/coQstFlows';
import { prepareMxQstCart } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import reads from '../../utils/dstAddressContracts.cjs';
import presentation from './cartPresentation';
import evidence from '../../reporting/evidence/evidenceContext';
import contract from '../../utils/cartAddons.cjs';

const targets = {
  CL: ['SAM-24799', addConfiguredProductToClCart],
  MX: ['SAM-24979', prepareMxQstCart],
  CO: ['SAM-24890', addConfiguredProductToCoCart],
  PE: ['SAM-25070', addConfiguredProductToPeCart],
};

export async function verifyCartAddon(page, config, info, market) {
  const [id, add] = targets[market];
  const entry = { market, store: 'BASE_STORE', id };
  const { root, api } = reads.addressScope(config, entry);
  const cartUrl = new URL('cart', root);
  if (!info.title.startsWith(id + ' ') || cartUrl.href !== config.cartUrl.href) throw Error('CART_ADDON_SCOPE_INVALID');
  const readCart = async () => {
    const observer = reads.watchAddressReads(page, config, entry);
    try {
      await page.goto(cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await expect(page).toHaveURL(cartUrl.href);
      return await observer.read('cart');
    } finally { observer.stop(); }
  };
  await test.step('Add one paid product and verify the guest cart', async () => {
    const cart = await add(page, config);
    await cart.validateProductInCart();
    contract.verifyAddonLines(await readCart(), config.sku, null, market);
    await expect(page.getByRole('main').getByText(config.sku, { exact: true })).toBeVisible({ timeout: 30000 });
  });
  const sku = await test.step('Choose a distinct SKU under Products purchased together and add it once', async () => {
    // CL also renders a generic recommendations carousel at this position.
    // Its buttons and card markup are identical, so require the specific title.
    const carousels = page.locator('app-product-recommendation-v2');
    const heading = page.getByRole('heading', { name: contract.together });
    const section = carousels.filter({ has: heading });
    await page.locator('footer').last().scrollIntoViewIfNeeded({ timeout: 30000 });
    try {
      await expect(section, 'Cart requires Products purchased together').toHaveCount(1, { timeout: 45000 });
      await expect(section.getByRole('heading', { name: contract.together })).toBeVisible();
    } finally {
      const main = page.getByRole('main');
      await info.attach(market + ' cart headings', {
        body: JSON.stringify(await main.getByRole('heading').allTextContents()),
        contentType: 'application/json',
      });
      await info.attach(market + ' cart recommendations', {
        body: await main.screenshot({ animations: 'disabled', mask: [main.locator('input,iframe')] }),
        contentType: 'image/png',
      });
    }
    const selector = 'button[data-an-la="add to cart"]:enabled';
    const card = section.locator('app-product-v2').filter({ visible: true })
      .filter({ has: page.locator(selector) }).first();
    await expect(card).toBeVisible();
    const link = card.locator('a[data-an-la="display name click"]');
    const selected = contract.addonSku(await link.getAttribute('href'), config.sku, market);
    const [added] = await Promise.all([
      page.waitForResponse(response => {
        const url = new URL(response.url());
        return response.request().method() === 'POST' &&
          (url.origin + url.pathname).startsWith(api) &&
          /^carts\/[^/]+\/entries\/?$/.test((url.origin + url.pathname).slice(api.length));
      }, { timeout: 30000 }),
      card.locator(selector).click(),
    ]);
    if (!added.ok() || await added.finished()) throw Error('CART_ADDON_WRITE_FAILED');
    return selected;
  });
  await test.step('Verify both cart lines after reload and match each native quantity', async () => {
    const after = await readCart();
    contract.verifyAddonLines(after, config.sku, sku, market);
    for (const code of [config.sku, sku]) {
      const row = await presentation.findCartItemBySku(page, code);
      await expect(row.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
    }
    evidence.recordBusinessEvidence(info, {
      market, store: 'BASE_STORE', suite: 'DST', zephyrId: id,
      identity: 'guest', source: config.sku, addon: sku, quantity: 1, currency: contract.currencies[market],
    });
  });
}
