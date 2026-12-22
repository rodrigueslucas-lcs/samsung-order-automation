import { expect, test } from '@playwright/test';
import { withDstGuestScenario } from '../smb/dstGuestRewards';
import { assertStickySamples, attachDeliveryViewport, proveSticky, sampleViewport } from '../smb/qstMobileCheckout';
import { preparePeGuestDelivery } from './storefrontCheckout';

export function peStickyIdentity(value = process.env.DST_PE_STICKY_IDENTITY ?? 'registered') {
  if (value !== 'guest' && value !== 'registered') throw Error('DST_PE_STICKY_IDENTITY_INVALID');
  return value;
}

async function checkS2Delivery(page, next, info, label) {
  const atStep = step => url => url.origin === 'https://stg2.shop.samsung.com' &&
    url.pathname === '/pe/checkout/one' && url.searchParams.get('step') === 'CHECKOUT_STEP_' + step;
  await expect(page).toHaveURL(atStep('DELIVERY'));
  await expect(next).toBeEnabled({ timeout: 30000 });
  // Preserve all three measurements before bringing the action into view.
  const samples = await sampleViewport(page, next, label, info, 'PE');
  await test.step('Scroll to Continue and verify PE payment methods without selecting one', async () => {
    await next.scrollIntoViewIfNeeded();
    await expect(next).toBeInViewport({ ratio: 0.99 });
    await expect(next).toBeEnabled();
    await attachDeliveryViewport(page, info, 'PE Delivery action after scrolling');
    await expect(page).toHaveURL(atStep('DELIVERY'));
    await next.click();
    await expect(page).toHaveURL(atStep('PAYMENT'), { timeout: 90000 });
    await expect(page.getByRole('button', { name: /Tarjeta de Crédito \/ Débito/i })).toBeVisible({ timeout: 90000 });
    await info.attach('PE guest checkout navigation', {
      contentType: 'application/json',
      body: JSON.stringify({ paymentMethodsVisible: true, paymentSubmitted: false, deliveryClicks: 1 }),
    });
  });
  // Reaching Payment by scrolling does not establish the Zephyr sticky requirement.
  await test.step('Verify the original PE Delivery sticky measurements', async () => {
    assertStickySamples(samples, label);
  });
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
    const next = checkout.paymentContinueButton.filter({ visible: true });
    const label = 'PE Checkout payment navigation';
    if (config.environment === 'S2') {
      expect(checked).toEqual(['PE Cart checkout']);
      await checkS2Delivery(page, next, info, label);
      checked.push(label);
    } else {
      await inspect(next, label);
      await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
    }
    expect(checked).toEqual(['PE Cart checkout', 'PE Checkout payment navigation']);
  });
}
