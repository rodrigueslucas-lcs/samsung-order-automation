import { expect } from '@playwright/test';
import cl from '../../config/markets/cl';
import { addConfiguredProductToClCart } from './qstFlows';
import bogo from '../pe/bogoEvidence.cjs';
import { withDstGuestScenario } from '../smb/dstGuestRewards';
import { refreshCommercialCart, runCartPromotionCase } from '../smb/dstCartPromotions';
import { summary } from '../smb/dstQuickWinAssertions';

const base = { market:'CL', store:'BASE_STORE' };

export function verifyClGuestVoucher(browser, info) {
  return withDstGuestScenario(browser, info, 'CL', 'SAM-24796', async (page, config) => {
    const cart = await addConfiguredProductToClCart(page, config);
    await cart.validateProductInCart();
    await runCartPromotionCase(page, cart, config, { ...base, action:'voucher' });
  });
}

export function verifyClCheckoutPromotion(browser, info) {
  return withDstGuestScenario(browser, info, 'CL', 'SAM-24798', async (page, current) => {
    // The regular CL S2 SKU only has a price reduction. Use the established
    // QST BOGO fixture for the scenario requiring a checkout promotion.
    const config = current.environment === 'S2' && !process.env.CL_QST_SKU && !process.env.CL_QST_PDP_URL
      ? cl.getClQstConfig({ ...process.env, CL_QST_SKU:'SM-S928BZKILTL' }) : current;
    const cart = await addConfiguredProductToClCart(page, config);
    await expect(page.getByRole('main').getByText(config.sku, { exact:true }).first()).toBeVisible();
    const model = await refreshCommercialCart(page, cart, config, base);
    const paid = model.entries.filter(e => e.product.code === config.sku && e.totalPrice?.value > 0 && !e.giveAway);
    expect(paid).toHaveLength(1);
    expect(paid[0].quantity).toBe(1);
    const campaign = config.environment === 'S2' && config.sku === 'SM-S928BZKILTL';
    if (campaign) bogo.validateBogoCart(model, config.sku, [config.sku], 'CLP');
    await cart.proceedToCheckout();
    const email = page.getByPlaceholder(/Ingresa tu correo|correo electr[oó]nico|email/i).first();
    await email.fill('cl-dst-' + Date.now() + '@mailinator.com');
    await page.getByRole('button', { name:/Compra como invitad/i }).first().click();
    await expect(page).toHaveURL(config.baseUrl.href + 'checkout/one?step=CHECKOUT_STEP_CONTACT_INFO', { timeout:60000 });
    const panel = page.locator('cx-cart-totals-v2:visible');
    await expect(panel.getByRole('heading', { name:'Total', exact:true })).toBeVisible({ timeout:30000 });
    await info.attach('CL checkout summary', {
      body:await panel.screenshot({ animations:'disabled', mask:[panel.locator('input,iframe')] }),
      contentType:'image/png',
    });
    await info.attach('CL promotion evidence', {
      body:JSON.stringify({ sku:config.sku, entries:model.entries.length, messages:model.promotions.length,
        savings:model.totalDiscounts?.value, total:model.totalPrice?.value }),
      contentType:'application/json',
    });
    if (!model.promotions.length) throw Error('DST_PROMOTION_DATA_REQUIRED: no public message in CL checkout cart');
    await summary(page, cart, { read:async () => model }, { rightSide:true });
  });
}
