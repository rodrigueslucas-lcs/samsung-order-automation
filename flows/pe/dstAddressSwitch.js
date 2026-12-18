import { expect, test } from '@playwright/test';
import { withDstRegistered } from '../smb/dstQuickWins';
import { openDstDelivery, selectDstSavedAddress, proveDstDestination,
  dstShippingFixture, enterDstUnsavedShipping } from '../smb/dstAddressJourney';
import contracts from '../../utils/dstAddressContracts.cjs';
import screenshotSafety from '../smb/dstPilotSafety';
import CheckoutPage from '../../pages/CheckoutPage';
import CartPage from '../../pages/CartPage';
import catalog from '../../governance/dst-static-expansion.json';

export function matchesPeDestination(row, fixture) {
  const actual = [row?.line1, row?.line2, row?.district, row?.town, row?.region?.name].map(contracts.normalized);
  const wanted = [fixture.street, fixture.number, fixture.district, fixture.province, fixture.department].map(contracts.normalized);
  if (!actual.every(Boolean) || !wanted.every(Boolean)) throw Error('DST_PE_ADDRESS_LOCATION_UNPROVEN');
  return actual.every((value, index) => value === wanted[index]);
}

export async function editPeDestination(page) {
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  // PE renders a separate Edit link for each shipment, in addition to the
  // one attached to the shipping address. The number of shipments can vary.
  const header = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] .address-details')
    .filter({ has: page.locator('.address-details__delivery-address:visible') });
  const edit = header.locator('.delivery-item-actions a.actions__edit:visible').filter({ hasText: /Editar|Edit/i });
  await expect(edit).toHaveCount(1);
  await edit.click();
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
}

export async function ensurePeRequiredTerms(page) {
  // Returning from Payment preserves consent. Clicking the label again
  // revokes it and blocks the transition. Leave optional marketing alone.
  const terms = page.getByRole('checkbox', { name: /declaro que he le[ií]do/i });
  await expect(terms).toHaveCount(1);
  if (!await terms.isChecked()) await terms.check();
  await expect(terms).toBeChecked();
}

async function continuePeAddressToPayment(page) {
  const checkout = new CheckoutPage(page);
  await checkout.selectShippingMethod();
  await ensurePeRequiredTerms(page);
  await checkout.continueToPayment();
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
}

async function selectDifferentSavedAddress(page, reads, fixture) {
  const saved = await selectDstSavedAddress(page, reads);
  if (!matchesPeDestination(saved, fixture)) return saved;
  const rows = contracts.addresses(await reads.read('addresses'));
  const list = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"] app-customer-address-v2 app-address-list-v2');
  for (const radio of await list.getByRole('radio').all()) {
    const id = await radio.getAttribute('value');
    const row = rows.find(item => item.id === id);
    if (!row || !row.line1 || !row.line2 || !row.region?.name || !row.town || !row.district ||
        matchesPeDestination(row, fixture) || !await radio.isEnabled()) continue;
    const card = radio.locator('xpath=ancestor::mat-radio-button[1]');
    const text = contracts.normalized(await card.innerText());
    if (!contracts.addressParts(row).every(part => text.includes(part))) continue;
    await card.click();
    await expect(radio).toBeChecked();
    return row;
  }
  throw Error('BLOCKED: DST_DISTINCT_SAVED_ADDRESS_REQUIRED');
}

export async function verifyPeAddressSwitch(browser, info) {
  const entry = catalog.cases.find(row => row.id === 'SAM-25093' && row.market === 'PE' &&
    row.store === 'BASE_STORE' && row.kind === 'address-roundtrip' && row.action === 'switch');
  if (!entry || !info.title.startsWith(entry.id + ' ')) throw Error('DST_UNREGISTERED_STATIC_SCENARIO');
  await withDstRegistered(browser, info, entry.market, entry.id, async ({ page, config, addCart }) => {
    const screenshot = page.screenshot.bind(page);
    page.screenshot = options => screenshot(screenshotSafety.pilotScreenshotOptions(options, info));
    const reads = contracts.watchAddressReads(page, config, entry);
    try {
      const fixture = dstShippingFixture(config, entry);
      // This case starts at checkout. Reuse an existing eligible cart without
      // adding another unit, deleting products or changing their quantities.
      await page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded' });
      const { entries } = await reads.read('cart');
      if (!Array.isArray(entries) || (entries.length && !entries.some(row => row.product?.code === config.sku)) ||
          entries.some(row => !row.product?.code || !(row.quantity > 0) || row.giveAway || row.isServiceEntry)) {
        throw Error('BLOCKED: DST_PE_UNRELATED_CART_PRESERVED');
      }
      const cart = entries.length ? new CartPage(page, { cartUrl: config.cartUrl.href, sku: config.sku }) : await addCart();
      await openDstDelivery(page, cart, config, entry);
      const saved = await test.step('Reach payment with a distinct saved home address', async () => {
        const selected = await selectDifferentSavedAddress(page, reads, fixture);
        await continuePeAddressToPayment(page);
        await proveDstDestination(page, reads, selected);
        return selected;
      });
      await test.step('Edit the shipping address and verify the new destination at payment', async () => {
        await editPeDestination(page);
        contracts.verifyCartDestination(await reads.read('cart'), saved);
        await enterDstUnsavedShipping(page, config, entry, fixture);
        await continuePeAddressToPayment(page);
        const next = (await reads.read('cart')).deliveryAddress;
        if (!matchesPeDestination(next, fixture) || matchesPeDestination(saved, fixture)) {
          throw Error('DST_CHANGED_ADDRESS_NOT_PERSISTED');
        }
        await proveDstDestination(page, reads, next);
        await info.attach('PE address change at Payment', {
          body: JSON.stringify({ savedAddressVerified: true, newDestinationMatched: true, paymentSubmitted: false }),
          contentType: 'application/json',
        });
      });
    } finally { reads.stop(); }
  });
}
