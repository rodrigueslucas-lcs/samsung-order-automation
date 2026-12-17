import { expect } from '@playwright/test';
import GuestLoginPage from '../../pages/GuestLoginPage';
import pe from '../../config/markets/pe';
import { addConfiguredProductToPeCart } from '../pe/storefrontCheckout';
import { withDstGuestScenario } from './dstGuestRewards';
import bogo from '../pe/bogoEvidence.cjs';
import { refreshCommercialCart } from './dstCartPromotions';
import { summary } from './dstQuickWinAssertions';

export async function verifyPeCheckoutPromotion(browser, info) {
  const id = 'SAM-25069';
  if (!info.title.startsWith(id + ' ')) throw Error('DST_PE_PROMOTION_SCOPE');
  await withDstGuestScenario(browser, info, 'PE', id, async (page, base) => {
    const config = base.environment === 'S2' && !process.env.PE_QST_SKU && !process.env.PE_QST_PDP_URL
      ? pe.getPeQstConfig({ ...process.env, PE_QST_SKU: 'SM-S931BDBLLTP' }) : base;
    const cart = await addConfiguredProductToPeCart(page, config, {
      addButtonName: /^(?:Preventa|Agregar al (?:carro|carrito)|Add to cart|Add to basket)$/i,
    });
    await expect(page.getByRole('main').getByText(config.sku, { exact: true }).first()).toBeVisible();
    const model = await refreshCommercialCart(page, cart, config, { market: 'PE', store: 'BASE_STORE' });
    const campaign = config.environment === 'S2' && config.sku === 'SM-S931BDBLLTP';
    const proof = campaign ? bogo.validatePeBogoCart(model, config.sku, [config.sku, 'SM-R630NZAALTA']) : null;
    await cart.proceedToCheckout();
    await new GuestLoginPage(page).checkoutAsGuest('pe-dst-' + Date.now() + '@mailinator.com');
    await expect(page).toHaveURL(config.baseUrl.href + 'checkout/one?step=CHECKOUT_STEP_CONTACT_INFO');
    const panel = page.locator('cx-cart-totals-v2').filter({ visible: true });
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'Total', exact: true })).toBeVisible();
    await info.attach('PE checkout summary', {
      body: await panel.screenshot({ animations: 'disabled', mask: [panel.locator('input,iframe')] }),
      contentType: 'image/png',
    });
    const paid = model.entries.filter(e => e.product.code === config.sku && e.totalPrice?.value > 0 && !e.giveAway);
    expect(paid).toHaveLength(1);
    expect(paid[0].quantity).toBe(1);
    await info.attach('PE promotion evidence', {
      body: JSON.stringify({ sku: config.sku, entries: model.entries.length, messages: model.promotions.length,
        savings: model.totalDiscounts?.value, total: model.totalPrice?.value }),
      contentType: 'application/json',
    });
    // PE renders BOGO Gift beside each free product even when Commerce
    // has no public firedMessages. Match the actual checkout panel.
    if (proof) {
      const visible = text => panel.getByText(text, { exact: true }).filter({ visible: true });
      await expect(visible('BOGO Gift')).toHaveCount(proof.gifts.length);
      await expect(visible('GRATIS')).toHaveCount(proof.gifts.length);
      await expect(visible('Galaxy S25')).toHaveCount(2);
      await expect(visible('Galaxy Buds3 Pro')).toHaveCount(1);
    } else if (!model.promotions.length) throw Error('DST_PROMOTION_DATA_REQUIRED: no public message in PE checkout cart');
    await summary(page, cart, { read: async () => model }, { rightSide: true });
  });
}
