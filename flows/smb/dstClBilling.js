import { expect } from '@playwright/test';
import { selectClCheckoutOption } from '../cl/qstFlows';

// Exact existing CL QST invoice fixture; never generated from customer data.
export const clBillingFixture = Object.freeze({ companyId: '12345678-5', companyName: 'QA AUTOMATION LTDA', commercializeTxt: 'Tecnologia', phone: '987654321', region: 'Metropolitana', commune: 'Alhué', street: 'QA AUTOMATION BILLING', number: '124' });

export async function enterClBilling(page, shipping) {
  await shipping.getByText(/^Factura$/i).filter({ visible: true }).first().click();
  const billing = shipping.locator('app-billing-address-v2');
  await expect(billing).toBeVisible();
  const same = billing.locator('input[name="sameAsShipping"]');
  if (await same.isChecked()) await same.uncheck({ force: true });
  await expect(same).not.toBeChecked();
  for (const name of ['companyId','companyName','commercializeTxt','phone']) {
    const field = billing.locator(`input[name="${name}"]:visible`);
    await field.fill(clBillingFixture[name]);
    if (name === 'companyId') await expect.poll(async () => (await field.inputValue()).replace(/\./g, '')).toBe(clBillingFixture[name]);
    else await expect(field).toHaveValue(clBillingFixture[name]);
  }
  const region = billing.locator('mat-select[name="regionIso"]:visible');
  const town = billing.locator('mat-select[name="town"]:visible');
  await selectClCheckoutOption(page, region, /Metropolitana/i);
  await selectClCheckoutOption(page, town, /Alhu[eé]/i);
  await expect(region).toContainText(/Metropolitana/i);
  await expect(town).toContainText(/Alhu[eé]/i);
  for (const [name, value] of [['line2',clBillingFixture.street],['line1',clBillingFixture.number]]) {
    const field = billing.locator(`input[name="${name}"]:visible`);
    await field.fill(value); await expect(field).toHaveValue(value);
  }
  const saves = billing.locator('input[name="saveInAddressBook"]');
  for (let index = 0; index < await saves.count(); index++) {
    const save = saves.nth(index);
    if (await save.isChecked()) await save.uncheck({ force: true });
    await expect(save).not.toBeChecked();
  }
  return clBillingFixture;
}
