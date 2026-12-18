import { expect } from '@playwright/test';
import contracts from '../../utils/dstAddressContracts.cjs';
import delivery from '../../utils/dstCoEppDelivery.cjs';

export function watchCoHomeDelivery(page, cfg, info) {
  if (cfg.market !== 'CO' || cfg.program !== 'co_epp_agre' || cfg.environment !== 'S2' ||
      !info.title.startsWith('SAM-24948 ')) throw Error('CO_EPP_HOME_SCOPE_REQUIRED');
  const reads = contracts.watchAddressReads(page, cfg, { market: 'CO', store: 'EPP' });
  const section = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  let saved, complete = false;
  return {
    async selected() {
      await expect(section.locator('input[name="addressOptionShipping"][value="SAVED_ADDRESS"]')).toBeChecked();
      await expect(section.locator('input[id="group0co-Normal-9-11"]')).toBeChecked();
      const service = section.locator('label[for="group0co-Normal-9-11"]');
      await expect(service).toBeVisible();
      await expect(service).toContainText(/env[ií]o|entrega|normal|est[aá]ndar/i);
      const terms = section.locator('input[name="termsAndCondition"]');
      await expect(terms).toBeChecked();
      await expect(section.getByText(/t[eé]rminos y condiciones/i).filter({ visible:true }).first()).toBeVisible();
      for (const name of ['privacyPolicy', 'termsAndConditionDeliveryInstallation']) {
        const box = section.locator('input[name="' + name + '"]');
        if (await box.count()) await expect(box).toBeChecked();
      }
      const cart = await reads.read('cart');
      const address = cart.deliveryAddress;
      const chosen = section.locator('mat-radio-button').filter({ has: page.locator('input:checked') });
      const matches = (await chosen.allInnerTexts()).filter(text =>
        contracts.addressParts(address).every(part => contracts.normalized(text).includes(part)));
      if (matches.length !== 1) throw Error('CO_EPP_SELECTED_ADDRESS_UNPROVEN');
      delivery.verifyStandard(cart, address, matches[0]);
      saved = address;
      await info.attach('CO EPP selected service', { body: await service.screenshot(), contentType: 'image/png' });
    },
    async collapsed() {
      if (!saved) throw Error('CO_EPP_SELECTION_REQUIRED');
      const visible = section.locator('.address-details__delivery-address .address__formatted-address:visible');
      await expect(visible).toBeVisible({ timeout: 30000 });
      delivery.verifyStandard(await reads.read('cart'), saved, await visible.innerText());
      await info.attach('CO EPP home delivery', { contentType: 'application/json',
        body: JSON.stringify({ termsChecked: true, standardSelected: true, collapsedAddressMatched: true }) });
      complete = true;
    },
    assertComplete() { if (!complete) throw Error('CO_EPP_HOME_NOT_PROVEN'); },
    stop: reads.stop,
  };
}
