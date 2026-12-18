import { expect } from '@playwright/test';
import contracts from '../../utils/dstAddressContracts.cjs';
import pickup from '../../utils/dstCoEppPickup.cjs';

export function watchCoPickup(page, cfg, info) {
  if (cfg.market !== 'CO' || cfg.program !== 'co_epp_agre' || cfg.environment !== 'S2' ||
      !info.title.startsWith('SAM-24949 ')) throw Error('CO_EPP_PICKUP_SCOPE_REQUIRED');
  const reads = contracts.watchAddressReads(page, cfg, { market: 'CO', store: 'EPP' });
  const section = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  const tab = section.getByRole('tab', { name: 'Recoge', exact: true });
  let code, complete = false;
  return {
    mode: 'pickup',
    async selected() {
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(section.locator('mat-select[name="pickupStoreSelect"]')).toContainText(/Bogot[aá], D\.C\./i);
      const store = section.locator('input[name="store_option"]:checked');
      await expect(store).toHaveCount(1);
      await expect(store).toBeEnabled();
      const row = store.locator('xpath=ancestor::*[self::label or self::li or @role="listitem"][1]');
      await expect(row).toContainText(pickup.storeName);
      const slot = section.locator('input[name="delivery_date_option"]:checked');
      await expect(slot).toHaveCount(1);
      await expect(slot).toBeEnabled();
      await expect(slot).toHaveAccessibleName(/Recoge entre/i);
      await expect(section.locator('input[name="termsAndCondition"]')).toBeChecked();
      await expect(section.locator('input[name="addressOptionShipping"][value="SAVED_ADDRESS"]:visible')).toHaveCount(0);
      await info.attach('CO EPP selected pickup store', {
        body: await row.getByText('Casa Samsung', { exact: true }).screenshot(), contentType: 'image/png',
      });
      code = pickup.assertPickup(await reads.read('cart'), cfg.sku);
    },
    async collapsed() {
      if (!code) throw Error('CO_EPP_PICKUP_SELECTION_REQUIRED');
      await expect(tab).toBeHidden();
      await expect(section.locator('input[name="store_option"]:visible')).toHaveCount(0);
      const mode = section.locator('.delivery-item-date:visible').filter({ hasText: pickup.pickupName });
      const location = section.getByText(pickup.storeName).filter({ visible: true });
      await expect(mode).toBeVisible({ timeout: 30000 });
      await expect(location).toBeVisible({ timeout: 30000 });
      pickup.verifySummary(await mode.innerText(), await location.innerText());
      pickup.assertPickup(await reads.read('cart'), cfg.sku, code);
      await info.attach('CO EPP collapsed pickup method', { body: await mode.screenshot(), contentType: 'image/png' });
      complete = true;
    },
    assertComplete() { if (!complete) throw Error('CO_EPP_PICKUP_NOT_PROVEN'); },
    stop: reads.stop,
  };
}
