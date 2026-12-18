import { expect } from '@playwright/test';
import { completePeEppCheckout } from '../eppPeCheckout';
import runtime from '../../utils/eppRuntimeData.cjs';
import delivery from '../../utils/peDstEppDelivery.cjs';

export async function verifyPeEppHomeDelivery(page, config, cartReads, info) {
  const entered = runtime.getEppRuntimeData(config)?.delivery;
  if (!entered) throw Error('BLOCKED: PE_EPP_DELIVERY_DATA_REQUIRED');
  let validated = false;
  const blocker = await completePeEppCheckout(page, config, async step => {
    if (step !== 'epp-pe-terms-accepted') return;
    const panel = page.getByRole('tabpanel', { name: 'Envío', exact: true });
    const selected = panel.locator('input[name$="delivery_mode_option"]:checked');
    await expect(selected).toHaveCount(1);
    const label = selected.locator('xpath=ancestor::label[1]');
    await expect(label).toBeVisible();
    await expect(label).toContainText(/Env[ií]o regular/i);
    await expect(label).toContainText(/Gratis|S\/.?\s*[\d,.]+/i);
    for (const name of [/autorizo el tratamiento/i, /declaro que he le[ií]do/i]) {
      await expect(page.getByText(name).filter({ visible: true }).first()).toBeVisible();
      await expect(page.getByRole('checkbox', { name })).toBeChecked();
    }
    validated = true;
  });
  if (blocker) throw Error('BLOCKED: ' + blocker.reason);
  if (!validated) throw Error('PE_EPP_DELIVERY_TERMS_NOT_PROVEN');
  await expect(page).toHaveURL(url => url.searchParams.get('step') === 'CHECKOUT_STEP_PAYMENT');
  const summary = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  const address = summary.locator('.address-details__delivery-address .address__formatted-address:visible');
  await expect(address).toBeVisible({ timeout: 30000 });
  await expect(summary).toContainText(/La entrega de tu producto.*\d{1,2} de \w+ de \d{4}/i);
  delivery.verifyHomeDelivery(await cartReads.read('cart'), await address.innerText(), entered);
  const method = page.locator('.cx-summary-label').filter({ hasText: /Env[ií]o regular/i, visible: true }).first();
  await expect(method).toBeVisible();
  await info.attach('PE EPP home delivery method', {
    body: await method.screenshot({ animations: 'disabled' }), contentType: 'image/png',
  });
  await info.attach('PE EPP home delivery checks', {
    body: JSON.stringify({ termsChecked: true, collapsedAddressMatched: true, cartDestinationMatched: true }),
    contentType: 'application/json',
  });
}
