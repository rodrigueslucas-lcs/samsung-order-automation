import { expect } from '@playwright/test';
import mx from '../../utils/mxConfig';
import { reachMxGuestDelivery } from '../../tests/markets/mx/dst/base-store/mxFlows';

export async function checkMxGuestBilling(page, base, info) {
  if (base.environment !== 'S2' || base.baseUrl.href !== 'https://stg2.shop.samsung.com/mx/') {
    throw Error('DST_MX_GUEST_BILLING_SCOPE');
  }
  const config = process.env.MX_QST_SKU || process.env.MX_SMOKE_SKU || process.env.MX_SMOKE_PDP_URL
    ? base : mx.getMxConfig({ ...process.env, MX_QST_SKU: 'SM-S936BDBMLTM' });
  const { checkout } = await reachMxGuestDelivery(page, config, 'mx.dst.billing@example.com');
  const delivery = page.locator('[data-activestepname="CHECKOUT_STEP_DELIVERY"]');
  const shipping = await checkout.fillDelivery({ postalCode: '01000', street: 'Avenida Revolucion', exteriorNumber: '1000' });
  expect(shipping.lookupStatus).toBe(200);
  expect(Boolean(shipping.selectedColonia && shipping.district && shipping.region)).toBe(true);
  await expect(delivery).toContainText(/Necesitas Factura Fiscal/i);
  const yes = delivery.getByRole('radio', { name: /^S[ií]$/i });
  await expect(yes).toHaveAttribute('name', 'companyInvoiceOption');
  const id = await yes.getAttribute('id');
  await delivery.locator(`label[for="${id}"]`).click();
  await expect(yes).toBeChecked();

  const request = delivery.getByText(/Adjunta tu C[eé]dula de Identifi(?:c)?aci[oó]n Fiscal/i).filter({ visible: true });
  await expect(request).toBeVisible();
  await expect(delivery.getByRole('heading', { name: /archivo PDF/i })).toBeVisible();
  await expect(delivery.getByText(/Constancia de Situaci[oó]n Fiscal.*no deber[aá] de exceder una fecha mayor a un mes/i)).toBeVisible();
  await expect(delivery.getByRole('button', { name: /haz click aqui para seleccionarlo/i })).toBeVisible();
  await expect(delivery.locator('input[type=file][name=fileDropRef]')).toBeEnabled();
  for (const field of ['companyName', 'companyPostal', 'companyRFC']) {
    const input = delivery.locator(`input[name="${field}"]`);
    // S2 renders only the upload control until it receives the certificate.
    await expect(input).toHaveCount(1);
    await expect(input).toBeDisabled();
    await expect(input).toHaveJSProperty('required', true);
  }
  await info.attach('mx-fiscal-document-required', { body: await request.screenshot(), contentType: 'image/png' });
  throw Error('BLOCKED: MX_S2_BILLING_FISCAL_PDF_REQUIRED. Provide an approved test fixture issued within one month. No file uploaded or payment attempted.');
}
