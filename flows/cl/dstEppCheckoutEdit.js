import { expect, test } from '@playwright/test';
import { dstEppConfiguration, withDstEpp } from '../smb/dstEppContext';
import { clShippingFixture, enterClShipping } from '../smb/dstClAddresses';
import { readClProgrammeServiceCart } from '../smb/dstServices';
import { eppContact } from '../smb/dstSummaryScenarios';
import { selectClEppReceipt } from '../eppClCheckout';
import { continueClRegisteredDeliveryToPayment } from './paymentFlows';
import edit from './clCheckoutEdit.cjs';
import policy from '../../utils/clDstEppCheckoutEdit.cjs';
import contracts from '../../utils/dstAddressContracts.cjs';
import receipt from '../../utils/clDstEppReceipt.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';
import server from '../../utils/eppServerProof.cjs';
import session from '../../utils/eppSession.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runClEppCheckoutEdit(browser, info) {
  contracts.requireProfileWrite();
  policy.assertScope(dstEppConfiguration('CL'), info);
  await withDstEpp(browser, info, 'CL', policy.id, async ({ page, config, addCart }) => {
    policy.assertScope(config, info);
    const address = clShippingFixture(config, 'EPP');
    // The existing pair ownership proof requires this exact region on both rows.
    if (!/^Metropolitana(?: de Santiago)?$/i.test(address.region)) {
      throw Error('BLOCKED: CL_EPP_METROPOLITANA_FIXTURE_REQUIRED');
    }
    const expectedEmail = session.getPrimaryEppCredentials(config).email;
    if (!expectedEmail?.trim()) throw Error('BLOCKED: CL_EPP_PRIMARY_ACCOUNT_REQUIRED');
    const reads = contracts.watchAddressReads(page, config, { market: 'CL', store: 'EPP', id: policy.id });
    const owner = server.watchEppServerProof(page.context(), config, { expectedEmail });
    const verifyOwner = async () => {
      await owner.settle();
      if (!owner.accepted()) throw Error('BLOCKED: CL_EPP_PRIMARY_ACCOUNT_REQUIRED');
    };
    try {
      const cart = await test.step('Verify Alianzas identity and add one approved product to an empty cart', async () => {
        const initial = receipt.assertCart(await readClProgrammeServiceCart(page, config));
        await expect(page).toHaveURL(config.cartUrl.href);
        await expect.poll(async () => {
          await owner.settle();
          return owner.accepted();
        }, { timeout: 30000, message: 'CL_EPP_PRIMARY_ACCOUNT_REQUIRED' }).toBe(true);
        const cart = await addCart();
        await cart.validateProductInCart();
        receipt.assertCart(await readClProgrammeServiceCart(page, config), config.sku, initial);
        await verifyOwner();
        return cart;
      });
      await test.step('Provide the approved registered contact at checkout', async () => {
        await cart.proceedToAuthenticatedCheckout();
        await business.proveCheckout(page, config);
        await verifyOwner();
        await eppContact(page, config);
        policy.assertDelivery(page.url(), reads);
      });
      const result = await test.step('Save a new address, reopen it from Payment, verify the edit and remove the new pair', () =>
        edit.saveCheckoutPair(page, reads, address, enterClShipping, {
          edit: true,
          alianzas: {
            config, info, verifyOwner,
            async continueToPayment(step, save) {
              await selectClEppReceipt(step);
              await expect(step.locator('app-billing-address-v2 input[name="sameAsShipping"]')).toBeChecked();
              await expect(save).toBeChecked();
              await verifyOwner();
              await continueClRegisteredDeliveryToPayment(page, { addressReady: true, storefront: config });
              business.assertStoreRoute(page.url(), config, /^checkout\//);
              await verifyOwner();
            },
          },
        }));
      evidence.recordBusinessEvidence(info, { market: 'CL', environment: 'S2', suite: 'DST',
        store: 'EPP', zephyrId: policy.id, ...result });
    } finally {
      reads.stop();
      owner.stop();
    }
  }, { preservePromotionalCart: true });
}
