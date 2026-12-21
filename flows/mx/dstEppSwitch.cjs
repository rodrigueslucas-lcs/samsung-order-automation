const { unsavedDestination } = require('./addressSwitch.cjs');

// Only use the existing MX checkout-only variation if the programme supplied
// exactly the same QA destination. Never substitute a missing EPP fixture.
function mxEppSwitch(config, entry, { selectDstSavedAddress, dstShippingFixture, hasFixture }) {
  if (entry.id !== 'SAM-25043' || entry.market !== 'MX' || entry.store !== 'EPP' ||
      entry.action !== 'switch' || config.market !== 'MX' || config.environment !== 'S2' ||
      config.program !== 'pymesmx') return {};
  let saved;
  return {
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
