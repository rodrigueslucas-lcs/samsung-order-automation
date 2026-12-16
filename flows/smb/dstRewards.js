import { expect } from '@playwright/test';
import assertions from './dstCartAssertions';
import { reachDelivery } from './dstQuickWins';
import { clShippingFixture, selectClSavedDestination } from './dstClAddresses';
import { enterCoShippingBilling } from './dstCoAddresses';
import { continueClRegisteredDeliveryToPayment } from '../cl/paymentFlows';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import { continueMxDeliveryToPaymentWithRecovery } from '../../tests/markets/mx/dst/base-store/mxFlows';
import coTransition from '../co/deliveryTransition.cjs';
import reminder from '../co/notificationReminder.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function selectMxRewardsShipping(page) {
  const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  const fresh = delivery.locator('input[name="addressOptionShipping"][value="NEW_ADDRESS"]');
  await expect(fresh).toHaveCount(1, { timeout: 30000 });
  const label = fresh.locator('xpath=ancestor::mat-radio-button[1]').getByText(/Nueva direcci[oó]n|New address/i);
  await expect(label).toBeVisible({ timeout: 30000 });
  if (!(await fresh.isChecked())) await label.click();
  await expect(fresh).toBeChecked();
  await expect(delivery.getByRole('textbox', { name: /postal|c[oó]digo postal/i })).toBeVisible({ timeout: 30000 });
}

export async function runRegisteredRewards(page, cart, config, entry, info, {suite = 'DST'} = {}) {
  if (!['DST','QST'].includes(suite) || entry.store !== 'BASE_STORE' || !['MX', 'CO', 'CL'].includes(entry.market)) throw new Error('DST_REGISTERED_REWARDS_SCOPE_NOT_REVIEWED');
  const stages = [];
  const prove = async stage => {
    const proof = await assertions.validateRewardsText(page, stage);
    stages.push(stage);
    evidence.recordBusinessEvidence(info, { suite, market: entry.market, zephyrId: entry.id, ...proof });
  };
  await prove('cart');
  const clSchema = entry.market === 'CL' ? page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'GET' && url.origin === `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com` &&
      url.pathname === '/tokocommercewebservices/v2/cl/dynamicforms/CHECKOUT_BILLING_ADDRESS';
  }, suite === 'QST' ? { timeout: 60000 } : {}) : null;
  clSchema?.catch(() => {});
  await reachDelivery(page, cart, entry.market);
  if (clSchema) {
    const response = await clSchema;
    if (!response.ok() || await response.finished()) throw new Error('DST_CL_CHECKOUT_SCHEMA_NOT_READY');
  }
  await prove('checkout');
  if (entry.market === 'MX') {
    const checkout = new MxCheckoutPage(page);
    await selectMxRewardsShipping(page);
    await checkout.fillDelivery({ postalCode: '01000', street: 'Avenida Revolucion', exteriorNumber: '1000' }, { registered: true });
    await continueMxDeliveryToPaymentWithRecovery(page, checkout, { postalCode: '01000' });
  } else if (entry.market === 'CL') {
    const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    await selectClSavedDestination(shipping, clShippingFixture(config, 'BASE_STORE').commune, { retainSelected: true });
    await continueClRegisteredDeliveryToPayment(page);
  } else {
    const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
    await enterCoShippingBilling(page, shipping);
    for (const name of ['termsAndCondition', 'termsAndCondition2']) {
      const box = shipping.locator(`input[name="${name}"]`);
      await reminder.dismissCoNotificationReminder(page); await box.check(); await expect(box).toBeChecked();
    }
    await coTransition.advanceCoDeliveryToPayment(page, shipping, shipping.getByRole('button', { name: /Continuar con el pago/i }), {
      click: async (target, control) => { await reminder.dismissCoNotificationReminder(target); await control.click(); },
    });
  }
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  await prove('payment');
  expect(stages.join(',')).toBe('cart,checkout,payment');
  // Never instantiate a payment submitter; the DST context denies submissions.
}
