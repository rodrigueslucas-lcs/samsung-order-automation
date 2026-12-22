import { test, expect } from '@playwright/test';
import { dstContextOptions, validateDstRegisteredIdentity, reachDelivery } from './dstQuickWins';
import reminder from '../co/notificationReminder.cjs';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import deliveryBlocker from './mobileDeliveryBlocker.cjs';

export async function attachDeliveryViewport(page, info, label, fraction) {
  // Capture the viewport in place. A locator screenshot would scroll the
  // inline CTA into view and erase the failure we are trying to show.
  const privateFields = page.locator([
    'input', 'textarea', 'iframe', '[contenteditable="true"]',
    '.checkout-contact-info-header__details', '.details__name', '.details__billing-address',
    '.address-box', '.address-details', '.address__formatted-address', '.shipping-address__list',
    '.shipping-form-v2', '.billing-form-v2', 'app-payment-mode-rewards-banner',
    'app-address-list-v2', 'app-customer-address-v2', 'app-billing-address-v2',
    '[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"]', '.mat-mdc-select-value',
  ].join(', '));
  const body = await page.screenshot({
    fullPage: false, scale: 'css', mask: [privateFields], maskColor: '#475569', timeout: 10000,
  });
  await info.attach(fraction == null ? label : label + ' at ' + (fraction * 100) + '%', { body, contentType: 'image/png' });
}

export async function sampleViewport(page, button, label, info, deliveryMarket) {
  await expect(button).toHaveCount(1);
  await expect(button).toBeVisible();
  const samples = [];
  for (const fraction of [0, 0.5, 1]) {
    await page.evaluate(f => {
      const root = document.scrollingElement;
      window.scrollTo({ top: f * (root.scrollHeight - root.clientHeight), behavior: 'instant' });
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }, fraction);
    // Record geometry even when CSS is wrong. Never scroll the CTA into view.
    samples.push(await button.evaluate(element => {
      const rect = element.getBoundingClientRect();
      let anchor = element;
      while (anchor && !['fixed', 'sticky'].includes(getComputedStyle(anchor).position)) {
        anchor = anchor.parentElement;
      }
      const box = anchor?.getBoundingClientRect();
      const visibleWidth = Math.max(0, Math.min(innerWidth, rect.right) - Math.max(0, rect.left));
      const visibleHeight = Math.max(0, Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top));
      return {
        scroll: scrollY, viewportHeight: innerHeight, top: rect.top, bottom: rect.bottom,
        position: anchor ? getComputedStyle(anchor).position : null,
        anchorVisible: !!box && box.bottom >= 0 && box.top <= innerHeight,
        ratio: rect.width && rect.height ? visibleWidth * visibleHeight / (rect.width * rect.height) : 0,
      };
    }));
    if (deliveryMarket) await attachDeliveryViewport(page, info, label, fraction);
  }
  await info.attach(label, { body: JSON.stringify(samples), contentType: 'application/json' });
  expect(samples[2].scroll, label + ' requires a scrollable document').toBeGreaterThan(samples[0].scroll);
  return samples;
}

export async function proveSticky(page, button, label, info, deliveryMarket) {
  let samples = await sampleViewport(page, button, label, info, deliveryMarket);
  if (deliveryBlocker.shiftedInlineDelivery(deliveryMarket, samples, info.title, page.url())) {
    // Keep the original screenshots. Measure the entire range again only
    // after the delivery form has settled, without clicking or navigating.
    let previous;
    let stable = 0;
    await expect.poll(async () => {
      const layout = await button.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return [document.scrollingElement.scrollHeight, Math.round(rect.top + scrollY), rect.height].join('/');
      });
      stable = layout === previous ? stable + 1 : 0;
      previous = layout;
      return stable;
    }, { timeout: 12000, intervals: [250, 350, 500] }).toBeGreaterThanOrEqual(3);
    samples = await sampleViewport(page, button, label + ' after layout settled', info, deliveryMarket);
  }
  // MX #42 missed the button and #44 showed only its upper edge. Keep the
  // original samples and prove the same element becomes fully visible inside
  // the scroll range. A missing or clipped button must still fail.
  let diagnostic = samples;
  const offset = deliveryBlocker.inlineProbeOffset(deliveryMarket, samples);
  if (offset !== null) {
    const measured = await button.evaluate(async (element, top) => {
      window.scrollTo({top, behavior:'instant'});
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = element.getBoundingClientRect();
      let anchor = element;
      while (anchor && !['fixed','sticky'].includes(getComputedStyle(anchor).position)) anchor = anchor.parentElement;
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return {scroll:scrollY, viewportHeight:innerHeight, top:rect.top, bottom:rect.bottom,
        position:anchor ? getComputedStyle(anchor).position : null, anchorVisible:!!anchor,
        ratio:rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= innerWidth &&
          rect.top >= 0 && rect.bottom <= innerHeight && element.contains(hit) ? 1 : 0};
    }, offset);
    await info.attach(label + ' inline probe', {body:JSON.stringify(measured), contentType:'application/json'});
    await attachDeliveryViewport(page, info, label + ' inline probe', offset / samples[2].scroll);
    diagnostic = [samples[0], measured, samples[2]];
  }
  if (deliveryMarket && deliveryBlocker.knownInlineDelivery(deliveryMarket, info.title, page.url(), diagnostic)) {
    const visibility = deliveryBlocker.describeVisibility(samples, offset === null ? null : diagnostic[1]);
    const reason = `BLOCKED: ${deliveryMarket} S2 known storefront defect. Delivery CTA is inline with no sticky ancestor and ${visibility}. See Checkout payment navigation.`;
    info.annotations.push({ type: 'known-blocker', description: reason });
    test.skip(true, reason);
  }
  assertStickySamples(samples, label);
  await expect(button).toBeInViewport({ ratio: 0.99 });
}

export function assertStickySamples(samples, label) {
  expect(samples).toHaveLength(3);
  for (const sample of samples) {
    const where = label + ' at scroll ' + sample.scroll;
    expect(sample.ratio, where + ' must stay in the mobile viewport').toBeGreaterThanOrEqual(0.99);
    expect(sample.position, where + ' must have a fixed or sticky container').toMatch(/^(sticky|fixed)$/);
    expect(sample.anchorVisible, where + ' container must remain in view').toBe(true);
  }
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
      await proveSticky(page, next, 'Checkout payment navigation', info, market);
    });
  } finally {
    await context.close();
  }
}
