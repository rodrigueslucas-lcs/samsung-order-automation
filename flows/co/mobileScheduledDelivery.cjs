const { expect } = require('@playwright/test');
const { coPaymentPanelReady } = require('./deliveryTransition.cjs');

// SAM-24924 checks the seven mobile screens. After the daily cutoff S2 can
// preselect this single offer without exposing a date picker. Do not click
// a different offer or infer that a delivery slot was booked.
async function hasOnlyScheduledDefault(page, delivery, info) {
  const url = new URL(page.url());
  if (!/^SAM-24924\b/.test(info?.title || '') ||
      url.origin !== 'https://stg2.shop.samsung.com' || url.pathname !== '/co/checkout/one' ||
      url.searchParams.get('step') !== 'CHECKOUT_STEP_DELIVERY') return false;
  const group = delivery.locator('ul.delivery_list').filter({ visible: true });
  const option = group.locator(':scope > li');
  const tab = option.locator('.delivery-mode-tab');
  if (await group.count() !== 1 || await option.count() !== 1 ||
      await tab.count() !== 1 || !await tab.isVisible() ||
      !/^Agenda tu envío \(Gratis\) Gratis$/.test((await tab.innerText()).trim().replace(/\s+/g, ' '))) return false;
  const radio = group.locator('input[type="radio"]');
  await expect(radio).toHaveCount(1);
  await expect(radio).toHaveAttribute('name', 'group0delivery_mode_option');
  await expect(radio).toBeEnabled();
  await expect(radio).toBeChecked();
  await expect(tab).toHaveClass(/\bselected-mode\b/);
  return true;
}

async function verifyScheduledTransition(page, info) {
  await expect(page).toHaveURL(url => url.origin === 'https://stg2.shop.samsung.com' &&
    url.pathname === '/co/checkout/one' && url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
  await expect.poll(() => coPaymentPanelReady(page), { timeout: 30000 }).toBe(true);
  await info.attach('CO mobile delivery default', {
    body: 'Only offer preselected by checkout: Agenda tu envío (Gratis). Payment methods visible. No slot booked by the test.',
    contentType: 'text/plain',
  });
}

module.exports = { hasOnlyScheduledDefault, verifyScheduledTransition };
