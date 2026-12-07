import { expect } from '@playwright/test';
import { withDstGuestScenario } from './dstGuestRewards';
import { reachMxGuestDelivery } from '../../tests/markets/mx/dst/base-store/mxFlows';
import { reachPeGuestDelivery } from '../pe/storefrontCheckout';
import evidence from '../../reporting/evidence/evidenceContext';

export async function proveGuestSaveAbsent(page, config, market) {
  if (market === 'MX') {
    const { checkout } = await reachMxGuestDelivery(page, config, 'mx.dst.guest.save@example.com');
    const proof = await checkout.fillDelivery({ postalCode: '01000', street: 'Avenida Revolucion', exteriorNumber: '1000' });
    expect(proof.lookupStatus).toBe(200);
  } else if (market === 'PE') await reachPeGuestDelivery(page, config);
  else throw new Error('DST_GUEST_SAVE_SCOPE_NOT_REVIEWED');
  await expect(page).toHaveURL(/CHECKOUT_STEP_DELIVERY/);
  const shipping = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  await expect(shipping).toBeVisible();
  const name = market === 'MX' ? /Guardar.*(direcci[oó]n|env[ií]o|Mi cuenta)|Save.*address/i : /Guardar datos de env[ií]o en Mi cuenta/i;
  await expect(shipping.getByRole('checkbox', { name }).filter({ visible: true })).toHaveCount(0);
}

export async function runGuestSaveCase(browser, info, market, id) {
  if ({ MX: 'SAM-24995', PE: 'SAM-25088' }[market] !== id) throw new Error('DST_GUEST_SAVE_SCOPE_NOT_REVIEWED');
  return withDstGuestScenario(browser, info, market, id, async (page, config) => {
    await proveGuestSaveAbsent(page, config, market);
    evidence.recordBusinessEvidence(info, { suite: 'DST', market, store: 'BASE_STORE', zephyrId: id, identity: 'guest', saveOptionVisible: false, profileWritePerformed: false });
  });
}
