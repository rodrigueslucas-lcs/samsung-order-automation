import { expect, test } from '@playwright/test';
import { reachMxGuestDelivery } from '../../tests/markets/mx/dst/base-store/mxFlows';

function mxCartWrite(path, site = 'mx') {
  if (!['mx', 'pymesmx'].includes(site)) throw Error('MX_PICKUP_STORE_REQUIRED');
  const target = 'https://s2-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/' + site + '/users/current/carts/current/' + path;
  return response => response.request().method() === 'POST' && response.url().split('?')[0] === target;
}

async function selectPickupLocation(page, area, key, name) {
  const combo = area.locator('mat-select[name="pickupStoreSelect-' + key + '"]:visible');
  await expect(combo).toHaveAttribute('aria-disabled', 'false', { timeout: 30000 });
  const option = page.getByRole('option', { name }).filter({ visible: true });
  // The delivery refresh may close the list while options are loading.
  await expect.poll(async () => {
    if (await combo.getAttribute('aria-expanded') !== 'true') await combo.click({ timeout:5000 });
    return option.isVisible();
  }, { timeout:35000, intervals:[600, 1000] }).toBe(true);
  await option.click();
  await expect(combo).toHaveText(name);
}

export async function verifyMxGuestPickup(page, config, info) {
  const { checkout } = await reachMxGuestDelivery(page, config, 'mx.dst.pickup.' + Date.now() + '@example.com');
  await checkout.fillDelivery({ postalCode:'01000', street:'Avenida Revolucion', exteriorNumber:'1000' });
  return selectMxPickupAndContinue(page, checkout, info, config.baseUrl, 'mx');
}

export async function selectMxPickupAndContinue(page, checkout, info, root, site) {
  const epp = site === 'pymesmx';
  const expected = 'https://stg2.shop.samsung.com/mx/' + (epp ? 'multistore/pymesmx/pymesmx/' : '');
  if ((!epp && site !== 'mx') || root.href !== expected) throw Error('MX_PICKUP_STORE_REQUIRED');
  const area = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await expect(page).toHaveURL(root.href + 'checkout/one?step=CHECKOUT_STEP_DELIVERY');
  const store = area.locator('label:visible').filter({ has: page.locator('input[name="store_option"]') })
    .filter({ hasText: /Centro de Servicio Samsung Polanco/i })
    .filter({ hasText: /7,\s*Dorcas,\s*Miguel Hidalgo\b/i });
  const pickupStatus = await test.step('Select pickup at the Samsung service center in Polanco', async () => {
    const tab = area.getByText(/^Recoger en tienda$/i).filter({ visible:true });
    await expect(tab).toBeVisible({ timeout:30000 });
    await tab.click();
    await selectPickupLocation(page, area, 'region', /^Ciudad de M\u00e9xico$/i);
    const pickupWrite = mxCartWrite('deliverymodes/updateDeliveryEntriesStorePickup', site);
    // MX posts a default store on district selection. Do not mistake that
    // acknowledgement for a subsequent explicit store selection.
    const [initial] = await Promise.all([
      page.waitForResponse(pickupWrite, { timeout:60000 }),
      selectPickupLocation(page, area, 'district', /^Miguel Hidalgo$/i),
    ]);
    expect(initial.status(), 'MX default pickup store').toBe(200);
    expect(await initial.finished()).toBeNull();
    if (!epp) await info.attach('MX pickup locations', {
      body: await area.screenshot({ animations:'disabled', mask:[area.locator('input,.address__formatted-address')] }),
      contentType:'image/png',
    });
    await expect(store).toBeVisible({ timeout:45000 });
    const radio = store.locator('input[name="store_option"]');
    await expect(radio).toBeEnabled();
    let selected = initial;
    if (!await radio.isChecked()) {
      [selected] = await Promise.all([
        page.waitForResponse(pickupWrite, { timeout:60000 }),
        store.click(),
      ]);
      expect(selected.status(), 'MX pickup update').toBe(200);
      expect(await selected.finished()).toBeNull();
    }
    await expect(radio).toBeChecked();
    await info.attach('MX selected pickup store', { body: await store.screenshot({ animations:'disabled' }), contentType:'image/png' });
    return selected.status();
  });
  await checkout.selectNoInvoice();
  await expect(store.locator('input[name="store_option"]')).toBeChecked();
  await expect(area.locator('input[name="store_option"]:checked')).toHaveCount(1);
  const [updated] = await Promise.all([
    page.waitForResponse(mxCartWrite('checkout/update', site), { timeout:60000 }),
    area.getByRole('button', { name:'Continuar', exact:true }).click(),
  ]);
  const addressField = !updated.ok() && (await updated.json().catch(() => null))?.errors
    ?.find?.(error => error?.type === 'ValidationError' && /^shippingAddress\.line[12]$/.test(error?.subject))?.subject;
  await info.attach('MX pickup and checkout responses', {
    body: JSON.stringify({ pickup:pickupStatus, checkout:updated.status(), invalidField:addressField || undefined }), contentType:'application/json',
  });
  if (!updated.ok()) {
    await area.scrollIntoViewIfNeeded();
    if (!epp) await info.attach('MX pickup delivery rejected', {
      body: await area.screenshot({ animations:'disabled', mask:[area.locator('input,iframe,.address-details,.address__formatted-address')] }),
      contentType:'image/png',
    });
    throw Error('MX pickup checkout/update rejected with HTTP ' + updated.status() + (addressField ? ' invalid ' + addressField : ''));
  }
  expect(await updated.finished()).toBeNull();
  await expect(page).toHaveURL(root.href + 'checkout/one?step=CHECKOUT_STEP_PAYMENT', { timeout:60000 });
  await expect(area).toBeVisible();
  await expect(store).toBeHidden();
  await assertMxPickupSummary(area, epp ? null : info);
  return { storePickup:true, pickupStoreMatched:true };
}

export async function assertMxPickupSummary(area, guestInfo) {
  await expect(area.locator('mat-select[name="pickupStoreSelect-region"]:visible')).toHaveCount(0);
  // The MX header renders the store address and pickup notice, not its display name.
  const address = area.locator('.address-details__delivery-address .address__formatted-address:visible');
  const notice = area.locator('.delivery-item-date:visible');
  await expect(address).toBeVisible({ timeout:30000 });
  await expect(notice).toBeVisible({ timeout:30000 });
  if (guestInfo) await guestInfo.attach('MX collapsed pickup summary', {
    body: await area.screenshot({ animations:'disabled', mask:[area.locator('input')] }),
    contentType:'image/png',
  });
  await expect.poll(async () => matchesPickupSummary(await notice.innerText(), await address.innerText()), {
    message:'Collapsed delivery must show the pickup notice and the selected Polanco store address', timeout:30000,
  }).toBe(true);
}

export function matchesPickupSummary(notice, address) {
  return /^Te enviaremos un mensaje cuando ya puedas recogerlo\.?$/i.test(notice.replace(/\s+/g, ' ').trim()) &&
    /\b7,\s*Dorcas,\s*Miguel Hidalgo,\s*Ciudad de M\u00e9xico\b/i.test(address);
}
