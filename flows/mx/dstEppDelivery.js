import { expect } from '@playwright/test';
import { matchesDestination } from './dstHomeDelivery';
import addresses from '../../utils/dstAddressContracts.cjs';

export function watchMxHomeDelivery(page, config, info) {
  if (config.market !== 'MX' || config.program !== 'pymesmx' || config.environment !== 'S2' ||
      !info.title.startsWith('SAM-25040 ')) throw Error('MX_EPP_HOME_SCOPE_REQUIRED');
  const reads = addresses.watchAddressReads(page, config, { market: 'MX', store: 'EPP' });
  const step = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  let selected = false, complete = false;
  return {
    async selected(mode, conditions) {
      if (!/^Entrega Est[aá]ndar$/i.test(mode)) throw Error('MX_EPP_STANDARD_DELIVERY_REQUIRED');
      const count = await conditions.count();
      const terms = step.getByRole('link', { name: /^T[eé]rminos y condiciones$/i }).filter({ visible: true });
      await expect(terms).toHaveCount(count);
      for (const box of await conditions.all()) {
        await expect(box).toHaveAccessibleName(/^Reconozco y acepto.*T[eé]rminos y condiciones/i);
        await expect(box).toBeChecked();
      }
      selected = true;
    },
    async collapsed(entered, lookup) {
      if (!selected || lookup?.lookupStatus !== 200) throw Error('MX_EPP_ADDRESS_LOOKUP_REQUIRED');
      await expect(page).toHaveURL(url => url.href.startsWith(config.rootUrl.href + 'checkout/') &&
        url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
      const summary = step.locator('.address-details__delivery-address .address__formatted-address:visible');
      await expect(summary).toBeVisible({ timeout: 30000 });
      await expect.poll(async () => matchesDestination(await summary.innerText(), {
        ...entered, selectedColonia: lookup.selectedColonia, district: lookup.district, region: lookup.region,
      }), { message: 'EPP collapsed address must match all six fields' }).toBe(true);
      const cart = await reads.read('cart');
      addresses.verifyCartDestination(cart, { line1: entered.exteriorNumber, line2: entered.street });
      if (cart.deliveryAddress.postalCode !== entered.postalCode) throw Error('MX_EPP_POSTAL_CODE_MISMATCH');
      await info.attach('MX EPP home delivery', { contentType: 'application/json',
        body: JSON.stringify({ standardDelivery: true, termsValidated: true, destinationMatched: true }) });
      complete = true;
    },
    assertComplete() { if (!complete) throw Error('MX_EPP_HOME_DELIVERY_NOT_PROVEN'); },
    stop: reads.stop,
  };
}
