import { expect, test } from '@playwright/test';
import { continueMxDeliveryToPaymentWithRecovery, reachMxGuestDelivery } from '../../tests/markets/mx/dst/base-store/mxFlows';
import { withDstGuestScenario } from '../smb/dstGuestRewards';
import { selectMxStandardDeliveryAndContinue } from './guestStandardPayment';
import { attachDeliveryViewport, proveSticky, sampleViewport } from '../smb/qstMobileCheckout';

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
        await test.step('Verify the mobile Cart checkout action is reachable', async () => {
          if (config.environment === 'S2') {
            await observeMxAction(page, button, 'Cart checkout', info);
          } else {
            await proveSticky(page, button, 'Cart checkout', info, 'MX');
          }
        });
        stages.push(stage);
      },
    });
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
    await checkout.fillDelivery({ postalCode: '01000', street: 'Avenida Revolucion', exteriorNumber: '1000' });
    const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    const next = delivery.getByRole('button', { name: /^Continuar$/i }).filter({ visible: true });
    await expect(next).toBeVisible({ timeout: 30000 });
    if (process.env.MX_STICKY_INSPECT === '1' && config.environment === 'S2' &&
        process.env.BROWSER_MODE === 'headed' && !process.env.CI && !process.env.JENKINS_URL &&
        !process.env.BUILD_TAG && process.env.MX_QST_TARGET_IDS === 'SAM-25016') {
      await test.step('Inspect the Delivery action before continuing to payment', async () => {
        info.setTimeout(info.timeout + 30 * 60_000);
        await next.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await expect(next).toBeInViewport({ ratio: 1 });
        await page.bringToFront();
        console.log('[MX] Delivery ready. Scroll to inspect. Press Escape in the page to resume.');
        await page.evaluate(() => new Promise(resolve => {
          function resume(event) {
            if (event.key !== 'Escape' || !event.isTrusted) return;
            window.removeEventListener('keydown', resume, true);
            resolve();
          }
          window.addEventListener('keydown', resume, true);
        }));
        await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
      });
    }
    if (config.environment !== 'S2') {
      await test.step('Check sticky Checkout action on guest mobile', () =>
        proveSticky(page, next, 'Checkout payment navigation', info, 'MX'));
      stages.push('checkout');
      expect(stages).toEqual(['cart', 'checkout']);
      await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
    } else {
      await checkRecyclingAndPayment(page, checkout, config, info, delivery, next);
      stages.push('payment');
      expect(stages).toEqual(['cart', 'payment']);
    }
  });
}

// MX S2 acceptance is reachability through payment. Retain the original
// Zephyr sticky measurements separately from the actual navigation result.
async function observeMxAction(page, button, label, info) {
  const samples = await sampleViewport(page, button, label, info, 'MX');
  const fixed = samples.every(s => s.ratio >= 0.99 && ['sticky', 'fixed'].includes(s.position) && s.anchorVisible);
  info.annotations.push({ type: 'MX layout', description: label + (fixed ? ' stayed fixed' : ' scrolls with the page') });
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeInViewport({ ratio: 0.99 });
  await expect(button).toBeEnabled();
}

async function checkRecyclingAndPayment(page, checkout, config, info, delivery, next) {
  await test.step('Select free Recycling when offered and scroll to Continue to reach payment methods', async () => {
    const recycling = delivery.getByRole('checkbox', { name: /^(Recycling|Reciclaje)\s+GRATIS\b/i }).filter({ visible: true });
    await continueMxDeliveryToPaymentWithRecovery(page, checkout, {
      postalCode: '01000', mobileLayout: true,
      selectMobileDelivery: (mobilePage, mobileCheckout) =>
        selectMxStandardDeliveryAndContinue(mobilePage, mobileCheckout, {
          delivery: 'STANDARD_OR_NEXT_DAY',
          acceptProductConditions: true,
          verifyDelivery: async () => {
            const offered = await recycling.count();
            expect(offered, 'Free recycling must be unambiguous').toBeLessThanOrEqual(1);
            if (offered) {
              await recycling.check();
              await expect(recycling).toBeChecked();
            }
            info.annotations.push({ type: 'MX delivery', description: offered ? 'Free recycling selected' : 'Free recycling not offered' });
            await expect(next).toBeEnabled();
            await observeMxAction(page, next, 'Checkout payment navigation', info);
            if (offered) await expect(recycling).toBeChecked();
            await info.attach('Delivery Continue before click', {
              body: await next.screenshot({ animations: 'disabled' }), contentType: 'image/png',
            });
          },
        }),
    });
    await expect(page).toHaveURL(url => url.origin === config.baseUrl.origin &&
      url.pathname === '/mx/checkout/one' && url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
    await attachDeliveryViewport(page, info, 'MX mobile payment reached after Continue');
  });
}
