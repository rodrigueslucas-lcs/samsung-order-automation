import { expect, test } from '@playwright/test';
import { reachPeGuestDelivery } from './storefrontCheckout';
import { testData } from '../../utils/testData';
import MarketPaymentPage from '../../pages/MarketPaymentPage';
import controls from './pickupControls.cjs';
import pickup from '../../utils/peGuestPickup.cjs';

export async function reachPePickupPayment(page, config, info) {
  const { checkout } = await reachPeGuestDelivery(page, config, { requireQuantityOne: true });
  const address = testData.address;
  await test.step('Complete the new guest address', async () => {
    await checkout.fillAddress(address);
    await checkout.validateAddressValues(address);
  });
  const panel = await controls.choosePickupStore(page, info, pickup.isPickupUpdate);
  await test.step('Complete billing and continue once with the selected store', async () => {
    await controls.fillPickupBilling(page, address);
    await checkout.acceptTerms();
    await expect(panel.locator('input[name="store_option"]:checked')).toHaveCount(1);
    await expect(checkout.paymentContinueButton).toBeEnabled({ timeout: 30000 });
    await checkout.paymentContinueButton.click();
  });
  const payment = new MarketPaymentPage(page, { market: 'PE' });
  await payment.validatePaymentPage({ expectedPaymentMode: /Tarjeta de Cr[eé]dito \/ D[eé]bito/i });
  await test.step('Match pickup text and chosen store in collapsed Delivery before payment', async () => {
    await expect(page).toHaveURL(config.baseUrl.href + 'checkout/one?step=CHECKOUT_STEP_PAYMENT');
    await expect(panel).toBeHidden();
    const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    await expect(delivery).toBeVisible({ timeout: 30000 });
    await info.attach('PE collapsed pickup summary', {
      body: await delivery.screenshot({ animations:'disabled', mask:[delivery.locator('input, .address__formatted-address')] }),
      contentType:'image/png',
    });
    await expect.poll(async () => pickup.matchesCollapsed(await delivery.innerText()), { timeout: 30000 }).toBe(true);
  });
  return payment;
}
