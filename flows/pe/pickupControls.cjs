const { expect, test } = require('@playwright/test');

async function selectLocation(page, key, value) {
  const combo = page.locator('mat-select[name="' + key + '"]:visible');
  await expect(combo).toHaveAttribute('aria-disabled', 'false', { timeout: 45000 });
  // Hydration can detach the matching option while the click is waiting for
  // stability. Reopen only a closed menu that still lacks the desired value.
  const option = page.getByRole('option', { name: value, exact: true });
  await expect.poll(async () => {
    if (await combo.getAttribute('aria-expanded') !== 'true') {
      if ((await combo.innerText()).trim() === value) return true;
      await combo.click();
    }
    if (!(await option.isVisible())) return false;
    try {
      await option.click({ trial: true, timeout: 3000 });
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      return false;
    }
    await option.click();
    return true;
  }, { timeout: 45000, intervals: [500, 1000, 1500] }).toBe(true);
  await expect(combo).toHaveAttribute('aria-expanded', 'false');
  await expect(combo).toContainText(value);
}

// Both PE storefronts use the same controls. The caller supplies the exact
// store-specific acknowledgement predicate, never a cross-store fallback.
async function choosePickupStore(page, info, isPickupUpdate) {
  const pickupTab = page.getByRole('tab', { name: /^Punto de recojo$/i });
  const panel = page.getByRole('tabpanel', { name: /^Punto de recojo$/i });
  await test.step('Open Punto de recojo', async () => {
    await expect(pickupTab).toBeEnabled({ timeout: 30000 });
    await pickupTab.click();
    await expect(panel).toBeVisible({ timeout: 30000 });
    await panel.getByText(/Encuentra una tienda cerca a ti/i).click();
  });
  await test.step('Select the available Miraflores store and verify its pickup acknowledgement', async () => {
    for (const [key, value] of [['department','LIMA'],['province','LIMA'],['district','MIRAFLORES']]) {
      await selectLocation(page, 'pickupStoreSelect-' + key, value);
    }
    const store = panel.locator('label').filter({ has: page.locator('input[name="store_option"]') })
      .filter({ hasText: /Santa Cruz\s+827\b/i });
    await expect(store).toBeVisible({ timeout: 45000 });
    await expect(store).toContainText(/MIRAFLORES/i);
    const radio = store.locator('input[name="store_option"]');
    await expect(radio).toBeEnabled();
    const [response] = await Promise.all([
      page.waitForResponse(isPickupUpdate, { timeout: 60000 }),
      store.click(),
    ]);
    expect(response.status()).toBe(200);
    await expect(radio).toBeChecked();
    await expect(page.getByText(/^RECOJO EN TIENDA$/i).filter({ visible:true }).first()).toBeVisible({ timeout: 30000 });
    await info.attach('PE selected pickup store', { body: await store.screenshot({ animations:'disabled' }), contentType:'image/png' });
  });
  return panel;
}

async function fillPickupBilling(page, address) {
  for (const [key, value] of [['departmentBilling',address.department],['municipalityBilling',address.province],['district',address.district]]) {
    await selectLocation(page, key, value);
  }
  for (const [key, value] of [['line1',address.street],['line2',address.number]]) {
    const field = page.locator('input[name="' + key + '"]:visible');
    await field.fill(value);
    await expect(field).toHaveValue(value);
  }
}

module.exports = { selectLocation, choosePickupStore, fillPickupBilling };
