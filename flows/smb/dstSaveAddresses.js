import { expect } from '@playwright/test';
import ProfilePage from '../../pages/ProfilePage';
import CheckoutPage from '../../pages/CheckoutPage';
import contracts from '../../utils/dstAddressContracts.cjs';
import writes from '../../utils/dstOwnedAddressWrites.cjs';
import { openDstDelivery, continueDstPayment, enterDstUnsavedShipping, dstShippingFixture, hasFixture, proveDstDestination } from './dstAddressJourney';
import { peAddressFixtures, selectPeNewBillingAddress, assertPeBilling } from './dstPeAddresses';
import { enterClBilling, clBillingFixture } from './dstClBilling';
import { enterCoShippingBilling } from './dstCoAddresses';

export function dstSavedFixtures(config, entry, now = Date.now()) {
  if (!['PE','CO','CL'].includes(entry.market)) throw Error('DST_SAVE_ADDRESS_MARKET_NOT_REVIEWED');
  if (entry.market === 'CO') return {
    shipping: { street: 'Carrera 7', number: `113-${now % 10000}` },
    billing: { street: 'Carrera 7', number: `114-${now % 10000}` },
  };
  const shipping = dstShippingFixture(config, entry);
  const billing = entry.market === 'PE' ? peAddressFixtures(config, entry.store).billing : clBillingFixture;
  // Existing ProfilePage QA fixture factory; retain approved city, identity,
  // invoice and numeric house data. Only the existing QA marker is unique.
  // PE checkout rejects the hyphen in the generated SAM marker as a special
  // character. Namespace the QA street with words, without changing the SAM
  // identity or the approved geography/house data used by the scenario.
  const markerId = entry.id.replace(/-/g, ' ');
  const qa = (kind, base) => ({ ...ProfilePage.prototype.qaAddress.call({ qaMarker: 'QA AUTOMATION' }, `DST ${markerId} ${now} ${kind}`, base), number: base.number });
  return { shipping: qa('S', shipping), billing: qa('B', billing) };
}

export async function enableDstAddressSaves(page) {
  const step = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  for (const component of ['app-customer-address-v2','app-billing-address-v2']) {
    const input = step.locator(component).locator('input[name="saveInAddressBook"]');
    await expect(input).toHaveCount(1);
    await expect(input).toBeEnabled();
    if (!await input.isChecked()) await input.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
    await expect(input).toBeChecked();
  }
}
export async function fillDstSavedFixtures(page, config, entry, fixtures) {
  const step = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  if (entry.market === 'CO') {
    await enterCoShippingBilling(page, step, { shippingNumber: fixtures.shipping.number, billingNumber: fixtures.billing.number });
  } else {
    await enterDstUnsavedShipping(page, config, entry, fixtures.shipping);
    if (entry.market === 'CL') await enterClBilling(page, step, fixtures.billing);
    else {
      const checkout = new CheckoutPage(page, entry.store === 'EPP' ? { storefront: config } : undefined);
      await selectPeNewBillingAddress(page);
      await checkout.validateDifferentBillingAddress(fixtures.billing);
      await assertPeBilling(page, fixtures.billing);
      await checkout.validateAddressValues(fixtures.shipping);
    }
  }
  await enableDstAddressSaves(page);
}

export async function runDstSaveAddresses(page, config, entry, reads, addCart, adapters = {}) {
  contracts.requireProfileWrite(process.env); // Before Cart/Checkout, not after a write.
  const ops = { openDstDelivery, dstSavedFixtures, fillDstSavedFixtures, continueDstPayment, proveDstDestination, ownedAddressSession: (...args) => writes.ownedAddressSession(...args, process.env), ...adapters };
  await ops.openDstDelivery(page, await addCart(), config, entry);
  const before = await reads.read('addresses');
  const fixtures = ops.dstSavedFixtures(config, entry);
  const session = ops.ownedAddressSession(page, reads, before, [fixtures.shipping, fixtures.billing], hasFixture);
  let failure;
  try {
    await ops.fillDstSavedFixtures(page, config, entry, fixtures);
    await ops.continueDstPayment(page, config, entry, { fresh: true, invoice: true });
    const cart = await reads.read('cart');
    if (!hasFixture(cart.deliveryAddress, fixtures.shipping) || !hasFixture(cart.billingAddress, fixtures.billing)) throw Error('DST_SAVED_ADDRESS_CART_READBACK_MISMATCH');
    const persisted = await session.proveSaved();
    if (persisted.length !== 2) throw Error('DST_SHIPPING_AND_BILLING_NOT_PERSISTED');
    await ops.proveDstDestination(page, reads, cart.deliveryAddress);
  } catch (error) { failure = error; throw error; }
  finally {
    try { await session.cleanup(); }
    catch (cleanup) {
      if (failure) throw new AggregateError([failure, cleanup], 'DST_ADDRESS_FAILURE_AND_OWNED_CLEANUP_FAILURE');
      throw cleanup;
    }
  }
}
