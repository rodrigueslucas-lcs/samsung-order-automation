import { expect, test } from '@playwright/test';
import { withDstGuestScenario } from '../smb/dstGuestRewards';
import { proveSticky } from '../smb/qstMobileCheckout';
import { preparePeGuestDelivery } from './storefrontCheckout';

export function peStickyIdentity(value = process.env.DST_PE_STICKY_IDENTITY ?? 'registered') {
  if (value !== 'guest' && value !== 'registered') throw Error('DST_PE_STICKY_IDENTITY_INVALID');
  return value;
}

export async function verifyPeGuestSticky(browser, info) {
  await withDstGuestScenario(browser, info, 'PE', 'SAM-25108', async (page, config) => {
    expect(page.viewportSize()).toEqual({ width: 390, height: 844 });
    expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(true);
    const checked = [];
    const inspect = (button, label) => test.step('Verify sticky ' + label, async () => {
      await expect(button).toBeEnabled({ timeout: 30000 });
      await proveSticky(page, button, label, info, 'PE');
      checked.push(label);
    });
    const { checkout } = await preparePeGuestDelivery(page, config, {
      observeStage: async stage => {
        if (stage === 'cart') {
          await expect(page).toHaveURL(url => url.origin === config.cartUrl.origin && url.pathname === '/pe/cart');
          await inspect(page.getByRole('button', { name: /^Continuar$/i }).filter({ visible: true }), 'PE Cart checkout');
        }
      },
    });
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
    await inspect(checkout.paymentContinueButton.filter({ visible: true }), 'PE Checkout payment navigation');
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
    expect(checked).toEqual(['PE Cart checkout', 'PE Checkout payment navigation']);
  });
}
