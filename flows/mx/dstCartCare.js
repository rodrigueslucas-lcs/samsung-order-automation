import { expect } from '@playwright/test';
import { openMxService } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import scope from '../../utils/mxStorefrontScope.cjs';

export async function verifyMxCartCare(page, config, info, before) {
  const programme = before ? config : null;
  const sku = config.sku;
  if (before && (!before.code || before.entries.length !== 1 || before.entries[0].product.code !== sku ||
      before.entries[0].quantity !== 1 || !Number.isInteger(before.entries[0].entryNumber))) {
    throw Error('MX_CARE_SINGLE_CART_ITEM_REQUIRED');
  }
  const { apiOrigin: api, cartPath } = scope.resolveMxStorefrontScope(config.cartUrl, programme);
  const carts = cartPath.slice(0, -'current'.length);
  const observe = (method, path) => page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === method && url.origin === api && path(url.pathname);
  }, { timeout: 60000 });

  await openMxService(page, 'Samsung Care\\+');
  const dialog = page.getByRole('dialog').filter({ hasText: /Samsung Care\+/i });
  await expect(dialog).toBeVisible();
  const plan = dialog.getByRole('radio', { checked: true }).filter({ visible: true });
  await expect(plan).toHaveCount(1);
  const terms = dialog.getByRole('checkbox').filter({ visible: true });
  await expect(terms.first()).toBeVisible();
  for (const box of await terms.all()) {
    if (!await box.isChecked()) await box.locator('..').click();
    await expect(box).toBeChecked();
  }
  const add = dialog.getByRole('button', { name: /Agregar al carrito/i });
  await expect(add).toBeEnabled();
  const planSku = await add.getAttribute('data-modelcode');
  expect(planSku).toMatch(/^[A-Z0-9-]+$/i);
  const quoted = Number(await add.getAttribute('data-modelprice'));
  expect(quoted).toBeGreaterThan(0);
  await expect(dialog.getByText(planSku, { exact: true })).toBeVisible();
  const [ack] = await Promise.all([
    observe('POST', value => {
      if (!value.startsWith(carts)) return false;
      const match = /^([^/]+)\/entries\/(\d+)\/services$/.exec(value.slice(carts.length));
      return Boolean(match && (!before || (['current', before.code].includes(match[1]) &&
        Number(match[2]) === before.entries[0].entryNumber)));
    }),
    add.click(),
  ]);
  expect(ack.ok(), 'The service must be accepted by the native cart').toBe(true);
  await expect(dialog).toBeHidden();
  const [response] = await Promise.all([
    observe('GET', value => value === cartPath),
    page.reload({ waitUntil: 'domcontentloaded' }),
  ]);
  expect(response.ok()).toBe(true);
  const model = await response.json();
  if (before) expect(model.code).toBe(before.code);
  return verifyLinkedMxCare(page, model, info, { sku, planSku, quoted });
}

export async function verifyLinkedMxCare(page, model, info, { sku, planSku, quoted }) {
  const main = page.getByRole('main');
  expect(model.entries).toHaveLength(2);
  const service = model.entries.find(row => row.isServiceEntry);
  const phone = model.entries.find(row => !row.isServiceEntry);
  expect(phone).toMatchObject({ product: { code: sku }, quantity: 1,
    selectedAddedServices: [{ serviceProduct: { code: planSku }, quantity: 1 }] });
  expect(service).toMatchObject({ product: { code: planSku }, quantity: 1,
    totalPrice: { currencyIso: 'MXN' }, totalBasePrice: { currencyIso: 'MXN' } });
  // MX can discount the whole premium. Require a real priced plan and
  // reconcile its discount with both the net amount and cart total.
  expect(service.totalBasePrice.value).toBeCloseTo(quoted, 2);
  expect(service.discountValue).toBeGreaterThanOrEqual(0);
  expect(service.totalPrice.value).toBeGreaterThanOrEqual(0);
  expect(service.totalPrice.value).toBeCloseTo(service.totalBasePrice.value - service.discountValue, 2);
  expect(model.totalPrice.currencyIso).toBe('MXN');
  expect(model.totalPrice.value).toBeCloseTo(phone.totalPrice.value + service.totalPrice.value, 2);
  const proof = { sku, planSku, price: service.totalBasePrice.value, discount: service.discountValue,
    servicePrice: service.totalPrice.value, total: model.totalPrice.value };
  await expect(main.getByText(sku, { exact: true })).toBeVisible();
  await expect(main.getByText(/Samsung Care\+/i).filter({ visible: true }).first()).toBeVisible();
  const remove = main.getByRole('button', { name: /^(?:Eliminar|Remove) (?:Servicios (?:Adicionales|Especiales)|Samsung Care\+)$/i });
  await expect(remove).toHaveCount(1);
  await expect(remove).toBeVisible();
  await expect(remove).toBeEnabled();
  await remove.scrollIntoViewIfNeeded();
  await info.attach('cart-care', { contentType: 'application/json', body: JSON.stringify(proof) });
  await info.attach('cart-care-delete', { contentType: 'image/png', body: await main.screenshot({ animations:'disabled' }) });
  return planSku;
}
