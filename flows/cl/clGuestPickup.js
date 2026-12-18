import { expect, test } from '@playwright/test';
import { reachClGuestDelivery } from './qstGuestDesktop';
import { selectClCheckoutOption } from './qstFlows';

async function fillAddress(page, shipping) {
  await selectClCheckoutOption(page, shipping.locator('mat-select[name="regionIso"]:visible').first(), /Metropolitana/i);
  await selectClCheckoutOption(page, shipping.locator('mat-select[name="town"]:visible').first(), /Alhu[eé]/i);
  await shipping.locator('input[name="line2"]:visible').first().fill('QA AUTOMATION SHIPPING');
  await shipping.locator('input[name="line1"]:visible').first().fill('123');
}

async function choosePickupArea(page, panel, field, name) {
  const control = panel.locator('mat-select[name="pickupStoreSelect-' + field + '"]');
  await expect(control).toBeEnabled({ timeout:30000 });
  // The keyboard active option is often the first district (Las Condes),
  // even when a different option has been located. Click the exact row.
  const row = page.locator('.cdk-overlay-pane:visible').getByRole('option').filter({ hasText:name });
  await control.click({ timeout:15000 });
  try {
    await row.waitFor({ state:'visible', timeout:15000 });
  } catch (error) {
    // During hydration the native control may be focusable before its list
    // is populated. Reopen only the selector, never an order or cart action.
    if (error.name !== 'TimeoutError') throw error;
    await page.keyboard.press('Escape');
    await control.click({ timeout:15000 });
  }
  await row.click({ timeout:15000 });
  await expect(control).toContainText(name);
}

export async function selectClPickupStore(page, shipping) {
    const pickup = shipping.getByRole('tab', { name:/^Retiro en Tienda$/i });
    await pickup.click({ timeout:30000 });
    await expect(pickup).toHaveAttribute('aria-selected', 'true');
    const panel = shipping.getByRole('tabpanel', { name:/^Retiro en Tienda$/i });
    await choosePickupArea(page, panel, 'region', /Metropolitana de Santiago/i);
    await choosePickupArea(page, panel, 'district', /^Maip[uú]$/i);
    const store = panel.getByRole('listitem').filter({ hasText:/Samsung\s+Arauco\s+Maip[uú]/i });
    await expect(store).toContainText(/Dorcas,\s*7,\s*Maip[uú],\s*Metropolitana de Santiago,\s*Chile/i, { timeout:30000 });
    await expect(store).toContainText(/Stock disponible/i, { timeout:30000 });
    const radio = store.locator('input[name="store_option"]');
    await expect(radio).toBeEnabled();
    await radio.locator('xpath=ancestor::label[1]').click({ timeout:15000 });
    await expect(radio).toBeChecked();
    await expect(panel).toContainText(/Tu pedido estar[aá] listo entre\s+\d+\s+a\s+\d+\s+d[ií]as h[aá]biles/i);
    return radio;
}

export async function reachClPickupPayment(page, config, observe, guestEmail) {
  await reachClGuestDelivery(page, config, observe, guestEmail);
  const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await test.step('Enter a new address and choose an in-stock Samsung store with a collection window', async () => {
    await fillAddress(page, shipping);
    const radio = await selectClPickupStore(page, shipping);
    await fillAddress(page, shipping);
    const terms = shipping.getByRole('checkbox', { name:/^Acepto los t[eé]rminos y condiciones de Samsung\.com\/cl/i });
    if (!await terms.isChecked()) await terms.check({ force:true });
    await expect(terms).toBeChecked();
    await expect(radio).toBeChecked();
    await shipping.getByRole('button', { name:/Continuar al pago/i }).click({ timeout:30000 });
    await expect(page).toHaveURL('https://stg2.shop.samsung.com/cl/checkout/one?step=CHECKOUT_STEP_PAYMENT', { timeout:60000 });
  });
  await verifyClPickupSummary(page, shipping);
}

export async function verifyClPickupSummary(page, shipping) {
  await test.step('Check the collapsed delivery summary against the selected store', async () => {
    const destination = page.locator('.address-details__delivery-address .address__formatted-address:visible');
    await expect(destination).toHaveText(/^\s*Dorcas,\s*7,\s*Maip[uú],\s*Metropolitana de Santiago,\s*Chile(?:,\s*\d+)?\s*$/i, { timeout:30000 });
    const mode = page.locator('.delivery-item-date:visible').filter({ hasText:/Retiro en Tienda,\s*Gratuito/i });
    await expect(mode).toBeVisible({ timeout:30000 });
    await expect(shipping.locator('input[name="store_option"]:visible')).toHaveCount(0);
    await test.info().attach('CL-store-pickup-service', { body:await mode.screenshot(), contentType:'image/png' });
    await test.info().attach('CL-store-pickup-location', { body:await destination.screenshot(), contentType:'image/png' });
  });
}
