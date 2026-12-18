import { expect } from '@playwright/test';
import { clShippingFixture, enterClShipping } from '../smb/dstClAddresses';
import { eppContact } from '../smb/dstSummaryScenarios';
import { selectClEppReceipt } from '../eppClCheckout';
import { continueClRegisteredDeliveryToPayment } from './paymentFlows';
import business from '../../utils/eppBusinessAssertions.cjs';
import delivery from '../../utils/clDstEppDelivery.cjs';

export async function prepareClEppHomeDelivery(page, config, info) {
  await business.proveCheckout(page, config);
  const address = clShippingFixture(config, 'EPP');
  await eppContact(page, config);
  const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  // Only keep a saved selection if the entire approved destination matches.
  const selected = shipping.locator('mat-radio-button').filter({ has: page.locator('input[type="radio"]:checked') });
  const matched = (await selected.allInnerTexts()).filter(text => delivery.matchesAddress(text, address));
  if (matched.length !== 1) await enterClShipping(page, shipping, address);
  await selectClEppReceipt(shipping);
  const method = shipping.getByRole('listitem').filter({ hasText: /Despacho est[aá]ndar/i })
    .filter({ hasText: /2\s*-\s*4\s*d[ií]as/i, visible: true });
  await expect(method).toBeVisible({ timeout: 30000 });
  const terms = shipping.getByRole('checkbox', { name: /^Acepto los t[eé]rminos y condiciones/i });
  await expect(shipping.getByText(/t[eé]rminos y condiciones/i).filter({ visible: true }).first()).toBeVisible();
  await expect(terms).toBeEnabled();
  if (!await terms.isChecked()) await terms.check({ force: true });
  await expect(terms).toBeChecked();
  await info.attach('CL EPP standard delivery', {
    body: await method.screenshot({ animations: 'disabled' }), contentType: 'image/png',
  });
  // The shared CL adapter clicks this native 2–4 day service and verifies
  // the Alianzas delivery-mode update response before leaving Delivery.
  await continueClRegisteredDeliveryToPayment(page, { addressReady: true, storefront: config });
  business.assertStoreRoute(page.url(), config, /^checkout\//);
  await expect(page).toHaveURL(url => url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
  await expect(shipping.locator('input[name="line2"]:visible')).toHaveCount(0);
  const collapsed = shipping.locator('.address-details__delivery-address .address__formatted-address:visible');
  await expect(collapsed).toBeVisible({ timeout: 30000 });
  await expect.poll(async () => delivery.matchesAddress(await collapsed.innerText(), address), {
    message: 'The collapsed CL EPP delivery address must match the approved destination',
  }).toBe(true);
  await expect(page.locator('.text-date:visible').filter({ hasText: /Despacho est[aá]ndar/i }).first()).toBeVisible();
  return cart => delivery.verifyDestination(cart, address);
}
