import { assertMxPickupSummary, selectMxPickupAndContinue } from './dstGuestPickup';
import scope from '../../utils/mxStorefrontScope.cjs';
import receipts from '../../utils/dstEppReceipt.cjs';

export function createMxEppPickupProof(page, config, info) {
  receipts.assertReceiptRun(info, config, 'SAM-25041');
  let started = false, selected = false, proof;
  return {
    async selectAndContinue(checkout, lookup) {
      if (started) throw Error('MX_EPP_PICKUP_ALREADY_STARTED');
      started = true;
      if (lookup?.lookupStatus !== 200) throw Error('MX_EPP_ADDRESS_LOOKUP_REQUIRED');
      const { site } = scope.resolveMxStorefrontScope(page.url(), config, 'checkout/one');
      if (site !== 'pymesmx' || (config.apiSite && config.apiSite !== site)) {
        throw Error('MX_EPP_PICKUP_PROGRAM_REQUIRED');
      }
      const selection = await selectMxPickupAndContinue(page, checkout, info, config.rootUrl, site);
      if (selection?.storePickup !== true || selection.pickupStoreMatched !== true) {
        throw Error('MX_EPP_PICKUP_NOT_PROVEN');
      }
      selected = true;
    },
    async beforePayment() {
      // Provider readiness may have reloaded Payment after the first proof.
      if (!selected || proof || page.url() !== config.rootUrl.href + 'checkout/one?step=CHECKOUT_STEP_PAYMENT') {
        throw Error('MX_EPP_PICKUP_PAYMENT_REQUIRED');
      }
      await assertMxPickupSummary(page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]'));
      proof = { storePickup: true, pickupStoreMatched: true };
      await info.attach('MX EPP collapsed pickup summary', {
        body: JSON.stringify(proof), contentType: 'application/json',
      });
    },
    assertComplete() {
      if (!proof) throw Error('MX_EPP_PICKUP_NOT_PROVEN');
      return proof;
    },
  };
}
