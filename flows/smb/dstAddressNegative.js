import { expect } from '@playwright/test';
import MxCheckoutPage from '../../pages/MxCheckoutPage';
import { reachDelivery } from './dstQuickWins';
import { eppContact } from './dstSummaryScenarios';
import { clShippingFixture, enterClShipping } from './dstClAddresses';
import { selectCoAddressMode, proveCoDstCheckout } from './dstCoAddresses';
import runtime from '../../utils/eppRuntimeData.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';

export async function proveInvalidAddressField(page, field, value, settle = async () => {}) {
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  await expect(field).toBeVisible({ timeout: 30000 });
  await expect(field).toHaveCount(1);
  await field.fill(value); await field.press('Tab');
  await settle();
  await expect(field).toHaveValue(value);
  await expect.poll(() => field.evaluate(input => input.validity?.valid === false || input.getAttribute('aria-invalid') === 'true' || input.classList.contains('ng-invalid')), { message: 'The deliberately invalid native address field must be rejected' }).toBe(true);
  const error = field.locator('xpath=ancestor::mat-form-field[1]').locator('mat-error:visible').first();
  await expect(error).toBeVisible();
  await expect(error).toContainText(/inv[aá]lid|v[aá]lid|requerid|obligatori|required|mandatory|incorrect|ingresa|introduzca|no.*encontrad|no.*exist|^\s*Calle es necesario\s*$/i);
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
}

export async function runInvalidAddressCase(page, cart, config, entry) {
  const ids = { MX: { EPP: 'SAM-25042' }, CO: { EPP: 'SAM-24950' }, CL: { BASE_STORE: 'SAM-24820', EPP: 'SAM-24860' } };
  const approvedId = ids[entry.market]?.[entry.store];
  if (!approvedId || approvedId !== entry.id) throw new Error('DST_NEGATIVE_ADDRESS_SCOPE_NOT_REVIEWED');
  if (entry.store === 'EPP') {
    const customer = runtime.getEppContact(config);
    if (!customer) throw new Error('DST_EPP_APPROVED_CONTACT_DATA_REQUIRED');
    await cart.proceedToAuthenticatedCheckout();
    if (entry.market === 'CO') await proveCoDstCheckout(page, config);
    else await business.proveCheckout(page, config);
    if (/CHECKOUT_STEP_CONTACT_INFO/.test(page.url())) {
      if (entry.market === 'CL') await eppContact(page, config);
      else await business.completeContact(page, config, customer);
    }
  } else await reachDelivery(page, cart, entry.market);
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  if (entry.market === 'CL') {
    await enterClShipping(page, delivery, clShippingFixture(config, entry.store));
    return proveInvalidAddressField(page, delivery.locator('input[name="line2"]:visible').first(), '');
  }
  if (entry.market === 'CO') {
    await selectCoAddressMode(page, delivery, 'Shipping');
    return proveInvalidAddressField(page, delivery.locator('input[name="line2_b"]'), '');
  }
  const checkout = new MxCheckoutPage(page, { storefront: config });
  await checkout.waitForRegisteredAddressModes();
  const fresh = delivery.getByRole('radio', { name: /Nueva direcci[oó]n|New address/i }).filter({ visible: true });
  await expect(fresh).toHaveCount(1); await fresh.locator('xpath=ancestor::mat-radio-button[1]').click(); await expect(fresh).toBeChecked();
  const field = delivery.getByRole('textbox', { name: /postal|c[oó]digo postal/i }).filter({ visible: true });
  const lookup = page.waitForResponse(response => {
    const url = new URL(response.url());
    const origins = [`https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`, `https://${config.environment.toLowerCase()}-api-cdn.ecom-stg.samsung.com`];
    return response.request().method() === 'GET' && origins.includes(url.origin) && url.pathname.includes('getAddressForWardPostCode') && url.searchParams.get('postCode') === '00000';
  }, { timeout: 60000 });
  lookup.catch(() => {});
  return proveInvalidAddressField(page, field, '00000', async () => {
    const response = await lookup;
    if (response.status() >= 500 || [401,403].includes(response.status())) throw new Error(`DST_ADDRESS_LOOKUP_HTTP_${response.status()}`);
  });
}
