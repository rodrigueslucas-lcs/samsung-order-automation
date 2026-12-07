import { expect } from '@playwright/test';
import { withDstEpp } from './dstEppContext';
import runtime from '../../utils/eppRuntimeData.cjs';
import business from '../../utils/eppBusinessAssertions.cjs';

export async function runMxEppContactCase(browser, info) {
  return withDstEpp(browser, info, 'MX', 'SAM-25034', async ({ page, config, addCart }) => {
    const customer = runtime.getEppContact(config);
    if (!customer) throw new Error('DST_EPP_APPROVED_CONTACT_DATA_REQUIRED');
    const cart = await addCart();
    await cart.proceedToAuthenticatedCheckout();
    await business.proveCheckout(page, config);
    await expect(page).toHaveURL(/CHECKOUT_STEP_CONTACT_INFO/);
    // Existing MX helper requires prefilled registered email, fills/readbacks
    // mandatory fields, selects required radios and continues once to Delivery.
    await business.completeContact(page, config, customer);
    await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
    business.assertStoreRoute(page.url(), config, /^checkout\//);
  });
}
