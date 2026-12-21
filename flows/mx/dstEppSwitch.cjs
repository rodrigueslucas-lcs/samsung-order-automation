const { unsavedDestination } = require('./addressSwitch.cjs');
const { expect } = require('@playwright/test');
const { assertStoreRoute } = require('../../utils/eppBusinessAssertions.cjs');

// Only use the existing MX checkout-only variation if the programme supplied
// exactly the same QA destination. Never substitute a missing EPP fixture.
function mxEppSwitch(config, entry, { selectDstSavedAddress, dstShippingFixture, hasFixture }) {
  if (entry.id !== 'SAM-25043' || entry.market !== 'MX' || entry.store !== 'EPP' ||
      entry.action !== 'switch' || config.market !== 'MX' || config.environment !== 'S2' ||
      config.program !== 'pymesmx') return {};
  let saved;
  return {
    async editDstDelivery(page) {
      await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
      assertStoreRoute(page.url(), config, /^checkout\//);
      const address = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] .address-details__delivery-address:visible');
      await expect(address).toHaveCount(1);
      const edit = address.locator('xpath=ancestor::*[.//a[contains(@class,"actions__edit")]][1]')
        .locator('a.actions__edit').filter({ visible: true, hasText: /Editar|Edit/i });
      await expect(edit).toHaveCount(1);
      await edit.click();
      await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
      assertStoreRoute(page.url(), config, /^checkout\//);
    },
    async selectDstSavedAddress(page, reads) {
      saved = await selectDstSavedAddress(page, reads);
      return saved;
    },
    dstShippingFixture() {
      const fixture = dstShippingFixture(config, entry);
      if (!saved || !hasFixture(saved, fixture, 'MX')) return fixture;
      if (fixture.postalCode !== '01000' || fixture.street !== 'Avenida Revolucion' ||
          fixture.exteriorNumber !== '1000') return fixture;
      return { ...fixture, ...unsavedDestination(saved) };
    },
  };
}

module.exports = { mxEppSwitch };
