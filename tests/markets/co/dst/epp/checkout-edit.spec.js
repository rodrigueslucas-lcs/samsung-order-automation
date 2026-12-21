import { test, expect } from '@playwright/test';
import { dstEppConfiguration, withDstEpp } from '../../../../../flows/smb/dstEppContext';
import { dstSavedFixtures, fillDstSavedFixtures } from '../../../../../flows/smb/dstSaveAddresses';
import { continueDstPayment, editDstDelivery, proveDstDestination } from '../../../../../flows/smb/dstAddressJourney';
import { proveCoDstCheckout } from '../../../../../flows/smb/dstCoAddresses';
import edit from '../../../../../flows/co/dstEppCheckoutEdit.cjs';
import receipt from '../../../../../flows/co/dstEppReceipt.cjs';
import cartContract from '../../../../../utils/coDstEppCart.cjs';
import contracts from '../../../../../utils/dstAddressContracts.cjs';
import runtime from '../../../../../utils/eppRuntimeData.cjs';
import business from '../../../../../utils/eppBusinessAssertions.cjs';
import server from '../../../../../utils/eppServerProof.cjs';
import session from '../../../../../utils/eppSession.cjs';
import evidence from '../../../../../reporting/evidence/evidenceContext';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });
test.describe.configure({ retries: 0, timeout: 480000 });

test('SAM-24943 @dst @co @epp @p2 @registered @destructive - Add/Edit saved/new address on checkout page', async ({ browser }, info) => {
  contracts.requireProfileWrite();
  const entry = edit.entry;
  edit.assertScope(dstEppConfiguration('CO'), info);
  await withDstEpp(browser, info, 'CO', entry.id, async ({ page, config, addCart }) => {
    edit.assertScope(config, info);
    const contact = runtime.getEppContact(config);
    if (!contact) throw Error('BLOCKED: DST_APPROVED_CO_PROGRAMME_CONTACT_REQUIRED');
    const expectedEmail = session.getPrimaryEppCredentials(config).email;
    if (!expectedEmail?.trim()) throw Error('BLOCKED: CO_EPP_PRIMARY_ACCOUNT_REQUIRED');
    const owner = server.watchEppServerProof(page.context(), config, { expectedEmail });
    const reads = contracts.watchAddressReads(page, config, entry);
    const verifyOwner = async () => {
      await owner.settle();
      if (!owner.accepted()) throw Error('BLOCKED: CO_EPP_PRIMARY_ACCOUNT_REQUIRED');
    };
    try {
      const cart = await test.step('Verify programme identity and add one approved SKU to an empty cart', async () => {
        await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await expect(page).toHaveURL(config.cartUrl.href);
        const initial = await reads.read('cart');
        receipt.assertEmptyCart(initial);
        if (!initial.code) throw Error('BLOCKED: CO_EPP_CART_ID_REQUIRED');
        await expect.poll(async () => { await owner.settle(); return owner.accepted(); },
          { timeout: 30000, message: 'CO_EPP_PRIMARY_ACCOUNT_REQUIRED' }).toBe(true);
        const cart = await addCart();
        await cart.validateProductInCart();
        cartContract.assertSource(await reads.read('cart'), config.sku, initial);
        await verifyOwner();
        return cart;
      });
      await test.step('Complete the registered contact in the CO programme', async () => {
        await cart.proceedToAuthenticatedCheckout();
        await proveCoDstCheckout(page, config);
        edit.assertStep(page.url(), reads, 'CONTACT_INFO');
        await verifyOwner();
        await business.completeContact(page, config, contact);
        await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
        edit.assertStep(page.url(), reads, 'DELIVERY');
      });
      await test.step('Save separate addresses, edit the owned shipping address and verify persistence', async () => {
        await edit.saveAndEdit(page, reads, dstSavedFixtures(config, entry), {
          verifyOwner,
          fill: fixtures => fillDstSavedFixtures(page, config, entry, fixtures),
          continueToPayment: () => continueDstPayment(page, config, entry, { fresh: true, invoice: true }),
          proveDestination: expected => proveDstDestination(page, reads, expected),
          reopen: () => editDstDelivery(page, config, entry),
        });
      });
      evidence.recordBusinessEvidence(info, { market: 'CO', store: 'EPP', suite: 'DST', environment: 'S2',
        zephyrId: entry.id, shippingEdited: true, billingPreserved: true, ownedAddressCleanup: true, paymentSubmitted: false });
    } finally {
      owner.stop();
      reads.stop();
    }
  }, { preservePromotionalCart: true });
});
