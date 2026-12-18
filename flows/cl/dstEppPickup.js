import { expect, test } from '@playwright/test';
import { clShippingFixture, enterClShipping } from '../smb/dstClAddresses';
import { eppContact } from '../smb/dstSummaryScenarios';
import { selectClEppReceipt } from '../eppClCheckout';
import { selectClPickupStore, verifyClPickupSummary } from './clGuestPickup';
import business from '../../utils/eppBusinessAssertions.cjs';
import delivery from '../../utils/clDstEppDelivery.cjs';
import pickup from '../../utils/dstEppPickup.cjs';

export async function prepareClEppPickup(page, config, info) {
  if (config.market !== 'CL' || config.program !== 'alianzas' || config.environment !== 'S2' ||
      !info.title.startsWith('SAM-24861 ')) throw Error('CL_EPP_PICKUP_SCOPE_REQUIRED');
  await business.proveCheckout(page, config);
  const address = clShippingFixture(config, 'EPP');
  await eppContact(page, config);
  const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await test.step('Select the approved address and an in-stock Samsung Arauco Maipú pickup point', async () => {
    const selected = shipping.locator('mat-radio-button').filter({ has: page.locator('input[type="radio"]:checked') });
    const matches = (await selected.allInnerTexts()).filter(text => delivery.matchesAddress(text, address));
    if (matches.length !== 1) await enterClShipping(page, shipping, address);
    const store = await selectClPickupStore(page, shipping);
    await selectClEppReceipt(shipping);
    const save = shipping.locator('input[name="saveInAddressBook"]:visible');
    if (await save.count()) await expect(save).not.toBeChecked();
    const terms = shipping.getByRole('checkbox', { name: /^Acepto los t[eé]rminos y condiciones/i });
    if (!await terms.isChecked()) await terms.check();
    await expect(terms).toBeChecked();
    await expect(store).toBeChecked();
    await shipping.getByRole('button', { name: /Continuar al pago/i }).click({ timeout: 30000 });
    await expect(page).toHaveURL(url => url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT', { timeout: 60000 });
    business.assertStoreRoute(page.url(), config, /^checkout\//);
  });
  await verifyClPickupSummary(page, shipping);
  return cart => pickup.assertPickupMode(cart, 'CL');
}
