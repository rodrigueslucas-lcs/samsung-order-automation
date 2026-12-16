import { test, expect } from '@playwright/test';
import { dstContextOptions, validateDstRegisteredIdentity, reachDelivery } from './dstQuickWins';
import reminder from '../co/notificationReminder.cjs';
import presentation from './cartPresentation';
import MxCheckoutPage from '../../pages/MxCheckoutPage';

async function proveSticky(page, button, label, info) {
  await expect(button).toHaveCount(1);
  await expect(button).toBeVisible();
  const samples = [];
  for (const fraction of [0, 0.5, 1]) {
    await page.evaluate(f => {
      const root = document.scrollingElement;
      window.scrollTo({ top: f * (root.scrollHeight - root.clientHeight), behavior: 'instant' });
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }, fraction);
    const container = await presentation.validateStickyControl(button, label);
    await expect(button).toBeInViewport({ ratio: 0.99 });
    const point = await button.evaluate(element => {
      const box = element.getBoundingClientRect();
      return { scroll: window.scrollY, top: box.top, bottom: box.bottom };
    });
    samples.push({ ...point, position: container.position });
  }
  await info.attach(label, { body: JSON.stringify(samples), contentType: 'application/json' });
  expect(samples[2].scroll, label + ' requires a scrollable document').toBeGreaterThan(samples[0].scroll);
}

export async function checkMobileCheckout(browser, info, market, auth, addCart) {
  const options = dstContextOptions({ mobile: true });
  const context = await browser.newContext({ ...options, storageState: auth.requireAuthState() });
  try {
    await auth.applyAuthSessionStorage(context, { guardFuturePages: false });
    const page = await context.newPage();
    if (market === 'CO') await reminder.installCoNotificationReminder(page, { mobile: true });
    await validateDstRegisteredIdentity(page, auth, { mobile: true });
    expect(page.viewportSize()).toEqual(options.viewport);
    const cart = await addCart(page);
    await test.step('Verify sticky Checkout across the mobile Cart', async () => {
      await proveSticky(page, cart.continueButton, 'Cart checkout', info);
      await expect(cart.continueButton).toBeEnabled();
      if (market === 'MX') {
        await cart.proceedToAuthenticatedCheckout();
        await expect(page).toHaveURL(/CHECKOUT_STEP_(CONTACT_INFO|DELIVERY)/, { timeout: 60000 });
        if (page.url().includes('CHECKOUT_STEP_CONTACT_INFO')) {
          await new MxCheckoutPage(page).fillRegisteredContact({
            firstName: 'Cliente', lastName: 'Prueba', phone: '5512345678',
          });
        }
        await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/, { timeout: 60000 });
      } else {
        await reachDelivery(page, cart, market);
      }
    });
    await test.step('Verify sticky payment navigation across mobile Checkout', async () => {
      const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
      const name = market === 'MX' ? /^Continuar$/i : /Continuar con el pago/i;
      const next = delivery.getByRole('button', { name }).filter({ visible: true });
      // Delivery's route changes before the native modes request completes.
      // Wait for the actual CTA to be unhidden before sampling its placement.
      await next.waitFor({ state: 'visible', timeout: 30000 });
      await proveSticky(page, next, 'Checkout payment navigation', info);
    });
  } finally {
    await context.close();
  }
}
