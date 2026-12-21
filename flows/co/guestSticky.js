import { expect, test } from '@playwright/test';
import { withDstGuestScenario } from '../smb/dstGuestRewards';
import { proveSticky } from '../smb/qstMobileCheckout';

export function coStickyIdentity(environment, value = process.env.CO_QST_STICKY_IDENTITY ?? 'registered') {
  if (value === 'registered') return value;
  if (value !== 'guest' || environment !== 'S2') throw Error('CO_STICKY_IDENTITY_INVALID');
  return value;
}

export async function checkCoGuestSticky(browser, info, { cart, coGuestCheckout, fillCoGuestContact }) {
  await withDstGuestScenario(browser, info, 'CO', 'SAM-24925', async (page, config) => {
    expect(config.environment).toBe('S2');
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(true);
    info.annotations.push({ type: 'identity', description: 'guest' });
    const guestCart = await cart(page, { ...config, setupUrl: null });
    await expect(page).toHaveURL(url => url.origin === config.baseUrl.origin && url.pathname === '/co/cart');
    await test.step('Verify sticky Checkout across the mobile guest Cart', async () => {
      await proveSticky(page, guestCart.continueButton, 'Cart checkout', info, 'CO');
      await expect(guestCart.continueButton).toBeEnabled();
    });

    await test.step('Continue as guest to Delivery', async () => {
      await coGuestCheckout(page, guestCart);
      await fillCoGuestContact(page);
    });
    const onDelivery = url => url.origin === config.baseUrl.origin && url.pathname === '/co/checkout/one' &&
      url.searchParams.get('step') === 'CHECKOUT_STEP_DELIVERY';
    await expect(page).toHaveURL(onDelivery);
    await test.step('Verify sticky payment navigation across mobile guest Checkout', async () => {
      const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      const next = delivery.getByRole('button', { name: /Continuar con el pago/i }).filter({ visible: true });
      await next.waitFor({ state: 'visible', timeout: 30000 });
      await proveSticky(page, next, 'Checkout payment navigation', info, 'CO');
      await expect(page).toHaveURL(onDelivery);
    });
  });
}
