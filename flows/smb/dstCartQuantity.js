import { expect } from '@playwright/test';
import presentation from './cartPresentation';
import { refreshCommercialCart } from './dstCartPromotions';

export function controlledQuantity(model, sku) {
  if (!Array.isArray(model.entries) || model.entries.length !== 1 || model.entries[0].product.code !== sku || model.entries[0].giveAway === true || !Number.isSafeInteger(model.entries[0].quantity) || model.entries[0].quantity < 1) throw new Error('DST_QUANTITY_CLEAN_SINGLE_PRODUCT_REQUIRED');
  return model.entries[0].quantity;
}

export function quantitySource(model, sku, entry) {
  if (!entry.retainedSku) return model;
  const retained = entry.retainedSku;
  if (entry.market !== 'PE' || entry.store !== 'BASE_STORE' || entry.quantityMessages !== true ||
      sku === retained || model.entries?.length !== 2 ||
      controlledQuantity({ entries: model.entries.filter(line => line.product.code === retained) }, retained) !== 1) {
    throw new Error('DST_QUANTITY_RETAINED_PRODUCT_REQUIRED');
  }
  const source = { entries: model.entries.filter(line => line.product.code === sku) };
  controlledQuantity(source, sku);
  return source;
}

export function nativeQuantityRemovalDialog(page, market) {
  const title = /^¿?Eliminar (?:producto|produto) del carrito\??$/i;
  const semantic = page.getByRole('dialog').or(page.getByRole('alertdialog')).filter({ hasText: /¿?Eliminar (?:producto|produto) del carrito\??/i });
  const native = page.getByText(title).filter({ visible: true })
    .locator("xpath=ancestor::*[.//button[normalize-space()='Sí' or normalize-space()='Si' or normalize-space()='Sí, eliminar' or normalize-space()='Si, eliminar']][1]");
  const standard = semantic.or(native).filter({ visible: true });
  if (market === 'PE') {
    const pePanel = page.getByRole('dialog', { name: 'Eliminar del carrito', exact: true })
      .filter({ hasText: /Est[aá]s a punto de eliminar.+seguro de que desea continuar/is, visible: true })
      .filter({ has: page.getByRole('button', { name: 'No', exact: true }) });
    return standard.or(pePanel);
  }
  if (market !== 'CL') return standard;
  // CL's native "Eliminar producto" surface omits "del carrito". Scope
  // confirmation to its own visible panel, never a page-wide Si control.
  const clPanel = page.getByText(/^Eliminar producto$/i).filter({ visible: true })
    .locator("xpath=ancestor::*[.//button[normalize-space()='Sí' or normalize-space()='Si'] and .//button[normalize-space()='No']][1]")
    .filter({ hasText: /seguro de que desea continuar/i, visible: true });
  return standard.or(clPanel);
}

// On the PE two-item cart, the product label renders before the reloaded
// quantity controls. Require both lines to agree with the fresh cart GET
// before arming the single native mutation. Never retry a click.
export async function waitForPeQuantityControls(page, retainedSku, quantity, current, button) {
  const retained = await presentation.findCartItemBySku(page, retainedSku);
  await expect(retained.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
  const main = page.getByRole('main');
  await expect(main.getByText('Subtotal', { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 30000 });
  await expect(main.locator('[aria-busy="true"], [class*="skeleton" i], [class*="spinner" i]').filter({ visible: true })).toHaveCount(0, { timeout: 30000 });
  await expect(quantity).toHaveValue(String(current), { timeout: 30000 });
  await expect(button).toBeEnabled({ timeout: 30000 });
}

export async function runCompleteQuantity(page, cart, config, entry) {
  let model = quantitySource(await refreshCommercialCart(page, cart, config, entry), cart.sku, entry);
  const initial = controlledQuantity(model, cart.sku);
  const source = await presentation.findCartItemBySku(page, cart.sku);
  const nativeQuantity = source.getByRole('textbox', { name: 'Quantity', exact: true });
  await expect(nativeQuantity).toHaveValue(String(initial));
  const maximum = await nativeQuantity.getAttribute('max');
  if (maximum !== null && maximum !== '' && (!/^\d+$/.test(maximum) || !Number.isSafeInteger(Number(maximum)) || Number(maximum) < 1)) throw new Error('DST_QUANTITY_NATIVE_CAPACITY_INVALID');
  if (initial === Number.MAX_SAFE_INTEGER || maximum && initial >= Number(maximum) || !await source.getByRole('button', { name: '+', exact: true }).isEnabled()) throw new Error('DST_QUANTITY_INCREASE_CAPACITY_REQUIRED');
  const site = entry.store === 'EPP' ? config.program : entry.market.toLowerCase();
  const apiOrigin = `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`;
  for (const [name, wanted] of [['+', initial + 1], ['-', initial]]) {
    const item = await presentation.findCartItemBySku(page, cart.sku);
    const quantity = item.getByRole('textbox', { name: 'Quantity', exact: true });
    const button = item.getByRole('button', { name, exact: true });
    if (entry.retainedSku) {
      await waitForPeQuantityControls(page, entry.retainedSku, quantity, controlledQuantity(model, cart.sku), button);
    }
    const entryNumber = model.entries[0].entryNumber;
    if (!Number.isSafeInteger(entryNumber) || entryNumber < 0) throw new Error('DST_QUANTITY_NATIVE_ENTRY_REQUIRED');
    const acknowledged = page.waitForResponse(response => {
      const url = new URL(response.url());
      return ['PATCH','PUT'].includes(response.request().method()) && url.origin === apiOrigin &&
        url.pathname === `/tokocommercewebservices/v2/${site}/users/current/carts/current/entries/${entryNumber}`;
    }, { timeout: 30000 });
    acknowledged.catch(() => {});
    await button.click();
    const response = await acknowledged;
    if (response.request().postDataJSON()?.quantity !== wanted) throw new Error('DST_QUANTITY_NATIVE_REQUEST_MISMATCH');
    if (!response.ok() || await response.finished()) throw new Error('DST_QUANTITY_NATIVE_UPDATE_REJECTED');
    await cart.waitForQuantityValue(quantity, String(wanted));
    if (entry.quantityMessages) {
      const message = entry.market === 'PE' && entry.store === 'BASE_STORE'
        ? /^(?:Product quantity has been updated|La cantidad ha sido actualizada)[.!]?$/i
        : /^Product quantity has been updated[.!]?$/i;
      await expect(page.getByText(message).filter({ visible: true }).first()).toBeVisible();
    }
    model = quantitySource(await refreshCommercialCart(page, cart, config, entry), cart.sku, entry);
    expect(controlledQuantity(model, cart.sku), 'Native quantity must persist after a fresh GET').toBe(wanted);
  }
  const item = await presentation.findCartItemBySku(page, cart.sku);
  await item.getByRole('button', { name: /^Remove$|^Eliminar$/i }).click();
  // Reuse the existing native CartPage removal surface and confirmation copy.
  const dialog = nativeQuantityRemovalDialog(page, entry.market);
  await expect(dialog.first()).toBeVisible({ timeout: 30000 });
  await expect(dialog).toHaveCount(1);
  const confirm = dialog.getByRole('button', { name: /^S[ií](?:,\s*eliminar)?$/i });
  await expect(confirm).toHaveCount(1); await expect(confirm).toBeEnabled();
  const entryNumber = model.entries[0].entryNumber;
  if (!Number.isInteger(entryNumber) || entryNumber < 0) throw new Error('DST_NATIVE_CART_ENTRY_NUMBER_REQUIRED');
  const origin = `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`;
  const mutation = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'DELETE' && url.origin === origin && url.pathname === `/tokocommercewebservices/v2/${site}/users/current/carts/current/entries/${entryNumber}`;
  }, { timeout: 60000 });
  const [response] = await Promise.all([mutation, confirm.click()]); // One native confirmation, no API delete or replay.
  if (!response.ok() || await response.finished()) throw new Error('DST_NATIVE_CART_REMOVE_REJECTED: inspect the cart; no second confirmation.');
  if (entry.quantityMessages) {
    const message = entry.market === 'PE' && entry.store === 'BASE_STORE'
      ? /^(?:Product has been removed from\s*your\s*cart|El producto ha sido eliminado de (?:tu|su) carrito)[.!]?$/i
      : /^Product has been removed from\s*your\s*cart[.!]?$/i;
    await expect(page.getByText(message).filter({ visible: true }).first()).toBeVisible();
  }
  await expect(dialog).toBeHidden();
  const removed = await refreshCommercialCart(page, cart, config, entry);
  if (entry.retainedSku) {
    expect(controlledQuantity(removed, entry.retainedSku)).toBe(1);
    await expect(page.getByRole('main').getByText(cart.sku, { exact: true }).filter({ visible: true })).toHaveCount(0);
    const remaining = await presentation.findCartItemBySku(page, entry.retainedSku);
    await expect(remaining.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
    return;
  }
  expect(removed.entries).toHaveLength(0);
  await expect(page.getByRole('main').getByRole('textbox', { name: 'Quantity', exact: true }).filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: /^Remove$|^Eliminar$/i }).filter({ visible: true })).toHaveCount(0);
}
