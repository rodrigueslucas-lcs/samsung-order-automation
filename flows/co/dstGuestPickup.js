import { expect } from '@playwright/test';
import pickup from '../../utils/dstCoGuestPickup.cjs';
import reminder from './notificationReminder.cjs';

const update = '/deliverymodes/updateDeliveryEntriesStorePickup';

async function requirePickup(delivery, tab, info, latestModes) {
  try {
    await tab.waitFor({ state: 'visible', timeout: 30000 });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    const home = delivery.locator('[role="tab"]:visible').filter({ hasText: /^\s*Entrega\s*$/i });
    const offers = delivery.locator('ul.delivery_list:visible > li .delivery-mode-tab:visible')
      .filter({ hasText: /a tu domicilio|env[ií]o regular|agenda tu env[ií]o/i });
    const state = {
      native: await latestModes(),
      homeTab: await home.count(),
      homeModes: await offers.count(),
      pickupTabs: await delivery.locator('[role="tab"]').filter({ hasText: pickup.pickupName }).count(),
      pickupControls: await delivery.locator('mat-select[name="pickupStoreSelect"], input[name="store_option"]').count(),
      alertsOrProgress: await delivery.locator('[aria-busy="true"],[role="progressbar"],mat-spinner,[role="alert"],mat-error')
        .filter({ visible: true }).count(),
    };
    if (state.homeTab === 0 && state.homeModes === 1 && state.native?.count === 1) {
      state.singleModeTabs = await pickup.singleModeTabs(delivery);
    }
    await info.attach('CO delivery availability', { body: JSON.stringify(state), contentType: 'application/json' });
    if (state.homeTab === 1) await info.attach('CO available delivery tab', { body: await home.screenshot(), contentType: 'image/png' });
    if (state.homeModes) await info.attach('CO first available delivery offer', { body: await offers.first().screenshot(), contentType: 'image/png' });
    if (!pickup.homeOnly(state)) throw error;
    throw Error('BLOCKED: CO_S2_GUEST_PICKUP_UNAVAILABLE Only Entrega was offered for this SKU in Bogotá. No payment attempted.');
  }
}

async function fillPickupBilling(page, delivery) {
  // A guest may lose Same as Shipping when switching to a store.
  const department = delivery.locator('mat-select[name="departmentBilling"]');
  const same = delivery.locator('input[name="sameAsShipping"]:checked');
  await expect(department.or(same).filter({ visible: true }).first()).toBeVisible({ timeout: 30000 });
  if (await department.isVisible()) {
    for (const [field, value] of [['departmentBilling', 'Bogota, D.C.'], ['municipalityBilling', 'BOGOTA, D.C.']]) {
      const control = delivery.locator('mat-select[name="' + field + '"]');
      await control.click();
      await page.getByRole('option', { name: value, exact: true }).click();
      await expect(control).toContainText(value);
    }
    const street = delivery.locator('input[name="line1"]');
    const address = 'Carrera 7 #113-43, Oficina 607, Usaquen';
    await street.fill(address);
    await expect(street).toHaveValue(address);
  }
  await expect(delivery.locator('input[name="saveInAddressBook"]:checked')).toHaveCount(0);
}

export function watchCoGuestPickup(page, config, info) {
  if (config.environment !== 'S2' || config.baseUrl.href !== 'https://stg2.shop.samsung.com/co/' ||
      !info.title.startsWith('SAM-24908 ') || process.env.DST_DIRECT_ORDER_ID !== 'SAM-24908') {
    throw Error('CO_GUEST_PICKUP_SCOPE_REQUIRED');
  }
  const section = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  const tab = section.getByRole('tab', { name: 'Recoge', exact: true });
  const mode = section.locator('.delivery-item-date:visible').filter({ hasText: pickup.pickupName });
  const location = section.getByText(pickup.storeName).filter({ visible: true });
  let nativeRead, selectedPath, checkedCart, modes;
  const observe = request => { if (pickup.cartPath(request)) nativeRead = request; };
  const observeModes = response => {
    const url = new URL(response.url());
    if (response.request().method() !== 'GET' || url.origin !== 'https://s2-smb-api-cdn.ecom-stg.samsung.com' ||
        !/^\/tokocommercewebservices\/v2\/co\/users\/(?:anonymous|current)\/carts\/[A-Za-z0-9_-]+\/deliverymodes$/.test(url.pathname) ||
        !page.url().includes('CHECKOUT_STEP_DELIVERY')) return;
    modes = response.status() === 200 ? response.json().then(pickup.nativeModes).catch(() => null) : null;
  };
  page.on('request', observe);
  page.on('response', observeModes);

  async function verifyCollapsed() {
    await expect(tab).toBeHidden();
    await expect(section.locator('input[name="store_option"]:visible')).toHaveCount(0);
    await expect(mode).toBeVisible({ timeout: 30000 });
    await expect(location).toBeVisible();
    pickup.verifySummary(await mode.innerText(), await location.innerText());
    if (!selectedPath || !nativeRead || pickup.cartPath(nativeRead) !== selectedPath) throw Error('CO_GUEST_PICKUP_CART_REQUIRED');
    // Reuse only the native GET for this anonymous cart in this browser.
    const request = nativeRead;
    const response = await page.context().request.fetch(request, { method: 'GET', maxRedirects: 0, timeout: 30000 })
      .catch(() => { throw Error('CO_GUEST_PICKUP_READ_FAILED'); });
    try {
      if (response.status() !== 200 || response.url() !== request.url()) throw Error('CO_GUEST_PICKUP_READ_REJECTED');
      checkedCart = pickup.assertPersisted(await response.json(), config.sku, checkedCart);
    } finally {
      await response.dispose();
    }
  }

  return {
    async select(delivery) {
      await requirePickup(delivery, tab, info, () => modes);
      await reminder.dismissCoNotificationReminder(page);
      if (await tab.getAttribute('aria-selected') !== 'true') await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      const city = section.locator('mat-select[name="pickupStoreSelect"]');
      const bogota = /Bogot[aá], D\.C\./i;
      await expect(city).toBeVisible({ timeout: 30000 });
      if (!bogota.test(await city.innerText())) {
        await city.click();
        await page.getByRole('option', { name: bogota }).click();
      }
      await expect(city).toContainText(bogota);
      const store = section.getByText('Casa Samsung', { exact: true }).filter({ visible: true });
      await expect(store).toBeVisible({ timeout: 30000 });
      const selected = section.locator('input[name="store_option"]:checked');
      const row = selected.locator('xpath=ancestor::*[self::label or self::li or @role="listitem"][1]');
      if (!await row.filter({ hasText: pickup.storeName }).count()) {
        const [saved] = await Promise.all([
          page.waitForResponse(r => !!pickup.cartPath(r.request(), update), { timeout: 30000 }),
          store.click(),
        ]);
        if (!saved.ok() || await saved.finished()) throw Error('CO_GUEST_PICKUP_UPDATE_REJECTED');
        selectedPath = pickup.cartPath(saved.request(), update);
      } else if (nativeRead) selectedPath = pickup.cartPath(nativeRead);
      await expect(selected).toHaveCount(1);
      await expect(selected).toBeEnabled();
      await expect(row).toContainText(pickup.storeName);
      const slot = section.getByRole('radio', { name: /Recoge entre/i, disabled: false }).first();
      await expect(slot).toBeEnabled({ timeout: 30000 });
      if (!await slot.isChecked()) await slot.check();
      await expect(section.locator('input[name="delivery_date_option"]:checked')).toHaveAccessibleName(/Recoge entre/i);
      await expect(slot).toBeChecked();
      await fillPickupBilling(page, section);
      await expect(row).toContainText(pickup.storeName);
      await info.attach('CO selected pickup store', { body: await store.screenshot(), contentType: 'image/png' });
    },
    async collapsed() {
      await verifyCollapsed();
      await info.attach('CO collapsed pickup method', { body: await mode.screenshot(), contentType: 'image/png' });
    },
    async assertReady() {
      if (!checkedCart) throw Error('CO_GUEST_PICKUP_NOT_PROVEN');
      await verifyCollapsed();
    },
    stop() { page.off('request', observe); page.off('response', observeModes); },
  };
}
