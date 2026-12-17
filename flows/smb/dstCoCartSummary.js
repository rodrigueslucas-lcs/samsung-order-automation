import { expect } from '@playwright/test';
import { withDstGuestScenario } from './dstGuestRewards';
import { addConfiguredProductToCoCart } from '../../tests/markets/co/qst/base-store/coQstFlows';
import coConfig from '../../config/markets/co';
import { observeCart, summary } from './dstQuickWinAssertions';
import { cartDetails } from './dstSummaryScenarios';

export async function withCoDiscountCart(browser, info, id) {
  if (!['SAM-24884', 'SAM-24889'].includes(id)) throw Error('DST_CO_DISCOUNT_CASE_REQUIRED');
  await withDstGuestScenario(browser, info, 'CO', id, async (page, base) => {
    const config = base.environment === 'S2' && !process.env.CO_QST_SKU && !process.env.CO_QST_PDP_URL
      ? coConfig.getCoQstConfig({ ...process.env, CO_QST_SKU: 'SM-A346MLVELTC' }) : base;
    const readback = observeCart(page, 'CO', config.environment, { includeEntries: true });
    try {
      const cart = await addConfiguredProductToCoCart(page, config);
      await cart.validateProductInCart();
      const model = await readback.read();
      expect(model.entries).toMatchObject([{ product: { code: config.sku }, quantity: 1 }]);
      if (id === 'SAM-24884') {
        await summary(page, cart, readback, { rightSide: true });
        await cartDetails(page, readback, 'CO');
      } else {
        if (!model.promotions.length) throw Error('DST_PROMOTION_DATA_REQUIRED: no public promotion returned by Cart.');
        await cart.proceedToCheckout();
        await page.getByPlaceholder(/Escribe tu correo electr[oó]nico para tramitar el pedido/i)
          .fill('co-dst-' + Date.now() + '@mailinator.com');
        await page.getByRole('button', { name: 'Continuar como invitado', exact: true }).click();
        await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/, { timeout: 60000 });
        const checkout = await readback.read();
        expect(checkout.promotions).toEqual(model.promotions);
        await summary(page, cart, readback, { rightSide: true });
      }
      await info.attach('co-order-summary', { body: JSON.stringify({
        sku: config.sku, savings: model.totalDiscounts.value, total: model.totalPrice.value, promotions: model.promotions,
      }), contentType: 'application/json' });
    } finally {
      readback.stop();
    }
  });
}
