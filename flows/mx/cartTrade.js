import { expect, test } from '@playwright/test';

// Only prepare the dialogs. The caller owns the storefront, final submit and evidence.
async function selectAttribute(dialog, label, value) {
  await dialog.getByRole('button', { name: label, exact: true }).click();
  const region = dialog.getByRole('region', { name: label, exact: true });
  const option = region.getByRole('listitem').filter({ hasText: value });
  await expect(option).toBeVisible({ timeout: 30000 });
  await option.click();
  await expect(region).toBeHidden();
}

export async function prepareEcoRenueva(dialog) {
  await test.step('Identify the TV to recycle in Eco Renueva', async () => {
    await expect(dialog).toContainText(/Recicla tu televisor antiguo.*Eco Renueva/i, { timeout: 30000 });
    // Other Eco Renueva categories include fridges and washers. Only select a TV size.
    await selectAttribute(dialog, 'Selecciona tu producto', /^58” o más$/);
    await selectAttribute(dialog, 'Selecciona la marca', /^Samsung$/i);
    await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
    const condition = dialog.getByRole('heading', { name: /dispositivo est[aá] en buenas condiciones/i });
    const selectAi = dialog.getByRole('heading', { name: /Ingresa el número de serie de tu producto/i });
    // The optional campaign may precede or follow the TV assessment.
    // Visit each step at most once and wait for the actual review checkbox.
    const review = dialog.getByRole('checkbox');
    const seen = new Set();
    for (let step = 0; step < 2; step++) {
      await expect(condition.or(selectAi).or(review)).toBeVisible({ timeout: 30000 });
      if (await review.isVisible()) break;
      if (await condition.isVisible()) {
        if (seen.has('condition')) throw Error('MX_TRADE_UP_REPEATED_ASSESSMENT');
        seen.add('condition');
        await expect(dialog.getByRole('heading', { name: 'Samsung 58” o más' })).toBeVisible();
        await expect(dialog).toContainText(/Descuento Eco Renueva\s*\$[1-9]/);
        const next = dialog.getByRole('button', { name: 'Continuar', exact: true });
        await expect(next).toBeDisabled();
        await dialog.getByText('Sí', { exact: true }).click();
        await expect(next).toBeEnabled();
        await next.click();
        await expect(condition).toBeHidden({ timeout: 30000 });
      } else {
        if (seen.has('campaign')) throw Error('MX_TRADE_UP_REPEATED_CAMPAIGN');
        seen.add('campaign');
        await expect(selectAi).toBeVisible();
        await expect(dialog).toContainText(/cashback con Select AI/i);
        await expect(dialog.getByRole('textbox')).toHaveValue('');
        await dialog.getByRole('button', { name: 'Agregar descuento', exact: true }).click();
        await expect(selectAi).toBeHidden({ timeout: 30000 });
      }
    }
    await expect(review).toBeVisible({ timeout: 30000 });
  });
  return test.step('Confirm the reviewed TV service details', async () => {
    await expect(dialog).toContainText(/Samsung\s+58” o más/i, { timeout: 30000 });
    await expect(dialog).toContainText(/Eco Renueva/i);
    await expect(dialog).toContainText(/condiciones/i);
    const consent = dialog.getByRole('checkbox');
    await expect(consent).toHaveCount(1);
    const submit = dialog.getByRole('button', { name: /^Agregar(?: descuento)?$/i });
    if (!await consent.isChecked()) {
      await consent.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
    }
    await expect(consent).toBeChecked();
    await expect(submit).toBeEnabled();
    return submit;
  });
}

export async function prepareGalaxyCanje(dialog, next) {
  await test.step('Select Samsung Galaxy A01 Core and confirm its condition', async () => {
    await dialog.getByText('Samsung', { exact: true }).filter({ visible: true }).click();
    await dialog.getByText('GALAXY A01 CORE', { exact: true }).click();
    await dialog.getByRole('region', { name: 'Seleccione la capacidad' }).getByText('16GB', { exact: true }).click();
    await dialog.getByText('Red', { exact: true }).click();
    await next.click();
    await expect(dialog).toContainText(/Samsung\s*\|\s*GALAXY A01 CORE\s*\|\s*16GB\s*\|\s*Red/i);
    const yes = dialog.locator('label.condition-radio__button').filter({ hasText: /^\s*S[ií]\s*$/i });
    await yes.click();
    await expect(yes.locator('input')).toBeChecked();
    await next.click();
  });
  await test.step('Validate the staging IMEI and consent', async () => {
    const imei = dialog.getByRole('textbox');
    await imei.fill('517295184717843');
    await imei.blur();
    await expect(dialog.getByText(/El IMEI es válido/i)).toBeVisible();
    await dialog.locator('mat-checkbox .mdc-checkbox').click();
    await expect(dialog.locator('mat-checkbox input')).toBeChecked();
    await expect(next).toBeEnabled();
  });
}
