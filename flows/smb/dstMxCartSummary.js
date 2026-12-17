import { expect } from '@playwright/test';
import { withDstGuestScenario } from './dstGuestRewards';
import { observeCart, summary } from './dstQuickWinAssertions';
import { prepareMxQstCart } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import mx from '../../utils/mxConfig';

export async function validateMxGuestSummary(browser, info, id) {
  if (!['SAM-24973', 'SAM-24978'].includes(id) || !info.title.startsWith(id + ' ')) throw Error('DST_MX_SUMMARY_SCOPE');
  await withDstGuestScenario(browser, info, 'MX', id, async (page, base) => {
    const config = base.environment === 'S2' && !process.env.MX_QST_SKU && !process.env.MX_SMOKE_SKU && !process.env.MX_SMOKE_PDP_URL
      ? mx.getMxConfig({ ...process.env, MX_QST_SKU: 'SM-S936BDBMLTM' }) : base;
    const readback = observeCart(page, 'MX', config.environment, { includeEntries: true });
    try {
      const cart = await prepareMxQstCart(page, config);
      await cart.validateProductInCart();
      const model = await readback.read();
      expect(model.entries.filter(e => !e.giveAway)).toMatchObject([{ product: { code: config.sku }, quantity: 1 }]);
      await info.attach('MX order summary values', { body: JSON.stringify({
        sku: config.sku, savings: model.totalDiscounts?.value, tax: model.totalTax?.value, subtotal: model.subTotal?.value,
        total: model.totalPrice?.value, promotions: model.promotions.length,
      }), contentType: 'application/json' });
      await info.attach('MX cart before checkout', { body: await page.getByRole('main').screenshot({
        mask: [page.locator('input, iframe')], animations: 'disabled',
      }), contentType: 'image/png' });
      if (id === 'SAM-24978') {
        await cart.proceedToCheckout();
        await new MxCheckoutPage(page).startGuest('mx.dst.summary@example.com');
        await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/);
        const panel = page.locator('cx-cart-totals-v2').filter({visible:true});
        await expect(panel).toBeVisible();
        await info.attach('MX checkout promotions', {body:await panel.screenshot({animations:'disabled'}), contentType:'image/png'});
        const checkout = await readback.read();
        if (!checkout.promotions.length) throw Error('DST_PROMOTION_DATA_REQUIRED: No public applied promotion at MX checkout.');
        if (model.promotions.length) expect(checkout.promotions).toEqual(model.promotions);
      }
      await summary(page, cart, readback, { rightSide: true, mxCart: id === 'SAM-24973' });
    } finally {
      readback.stop();
    }
  });
}
