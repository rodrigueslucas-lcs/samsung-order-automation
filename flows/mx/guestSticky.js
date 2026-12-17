import { expect, test } from '@playwright/test';
import { reachMxGuestDelivery } from '../../tests/markets/mx/dst/base-store/mxFlows';
import { withDstGuestScenario } from '../smb/dstGuestRewards';
import { proveSticky } from '../smb/qstMobileCheckout';

export async function checkMxGuestSticky(browser, config, info) {
  await withDstGuestScenario(browser, info, 'MX', 'SAM-25016', async (page, base) => {
    expect(config.baseUrl.href).toBe(base.baseUrl.href);
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(true);
    const stages = [];
    const { checkout } = await reachMxGuestDelivery(page, config, 'mx.dst.mobile@example.com', {
      observeLayout: async stage => {
        if (stage !== 'cart') return;
        await expect(page).toHaveURL(url => url.origin === config.baseUrl.origin && url.pathname === '/mx/cart');
        const button = page.getByRole('button', { name: /^Finalizar Compra$/i }).filter({ visible: true });
        await expect(button).toBeEnabled();
        await test.step('Check sticky Cart action on guest mobile', () =>
          proveSticky(page, button, 'Cart checkout', info, 'MX'));
        stages.push(stage);
      },
    });
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
    await checkout.fillDelivery({ postalCode: '01000', street: 'Avenida Revolucion', exteriorNumber: '1000' });
    const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    const next = delivery.getByRole('button', { name: /^Continuar$/i }).filter({ visible: true });
    await expect(next).toBeVisible({ timeout: 30000 });
    await test.step('Check sticky Checkout action on guest mobile', () =>
      proveSticky(page, next, 'Checkout payment navigation', info, 'MX'));
    stages.push('checkout');
    expect(stages).toEqual(['cart', 'checkout']);
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  });
}
