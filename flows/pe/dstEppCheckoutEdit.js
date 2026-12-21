import { expect, test } from '@playwright/test';
import { dstEppConfiguration, withDstEpp } from '../smb/dstEppContext';
import { peAddressFixtures } from '../smb/dstPeAddresses';
import { eppContact } from '../smb/dstSummaryScenarios';
import { acceptPeEppTerms } from '../eppPeCheckout';
import { editPeDestination } from './dstAddressSwitch';
import edit from './checkoutSavedEdit.cjs';
import CheckoutPage from '../../pages/CheckoutPage';
import contracts from '../../utils/dstAddressContracts.cjs';
import receipt from '../../utils/peDstEppReceipt.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';
import server from '../../utils/eppServerProof.cjs';
import session from '../../utils/eppSession.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runPeEppCheckoutEdit(browser, info) {
  const id = 'SAM-25128';
  edit.assertMembershipScope(dstEppConfiguration('PE'), info);
  await withDstEpp(browser, info, 'PE', id, async ({ page, config, addCart }) => {
    edit.assertMembershipScope(config, info);
    const { shipping } = peAddressFixtures(config, 'EPP');
    const expectedEmail = session.getPrimaryEppCredentials(config).email;
    if (!expectedEmail?.trim()) throw Error('BLOCKED: PE_EPP_PRIMARY_ACCOUNT_REQUIRED');
    const reads = contracts.watchAddressReads(page, config, { market: 'PE', store: 'EPP', id });
    const owner = server.watchEppServerProof(page.context(), config, { expectedEmail });
    const verifyOwner = async () => {
      await owner.settle();
      if (!owner.accepted()) throw Error('BLOCKED: PE_EPP_PRIMARY_ACCOUNT_REQUIRED');
    };
    const readCart = async () => {
      await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(config.cartUrl.href);
      return reads.read('cart');
    };
    try {
      const cartCode = await test.step('1. Verify Membership VIP identity and check out one approved product', async () => {
        const initial = receipt.requireEmptyCart(await readCart());
        if (!initial) throw Error('BLOCKED: PE_EPP_CART_ID_REQUIRED');
        await expect.poll(async () => {
          await owner.settle();
          return owner.accepted();
        }, { timeout: 30000, message: 'PE_EPP_PRIMARY_ACCOUNT_REQUIRED' }).toBe(true);
        const cart = await addCart();
        await cart.validateProductInCart();
        receipt.requirePurchase(await readCart(), config.sku, initial);
        await verifyOwner();
        await cart.proceedToAuthenticatedCheckout();
        await business.proveCheckout(page, config);
        return initial;
      });
      await test.step('2. Provide registered contact details and reach Delivery', async () => {
        await verifyOwner();
        if (new URL(page.url()).searchParams.get('step') === 'CHECKOUT_STEP_DELIVERY') {
          await page.locator('[data-activestepname="CHECKOUT_STEP_CONTACT_INFO"] a.actions__edit:visible')
            .filter({ hasText: /Editar/i }).click();
        }
        await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/);
        await eppContact(page, config);
        await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
      });
      const verifiedReads = {
        ...reads,
        async read(key) {
          const data = await reads.read(key);
          await verifyOwner();
          if (key === 'cart') receipt.requirePurchase(data, config.sku, cartCode);
          return data;
        },
      };
      const checkout = new CheckoutPage(page, { storefront: config });
      await edit.saveAndEdit(page, verifiedReads, checkout, shipping, {
        editPeDestination, ensurePeRequiredTerms: acceptPeEppTerms, membership: { config, info, verifyOwner },
      });
      evidence.recordBusinessEvidence(info, {
        market: 'PE', store: 'EPP', suite: 'DST', environment: 'S2', zephyrId: id,
        savedAddressVerified: true, originalFieldsVerified: true, editedDestinationVerified: true,
        ownedAddressRemoved: true, paymentSubmitted: false,
      });
    } finally {
      reads.stop();
      owner.stop();
    }
  }, { preservePromotionalCart: true });
}
