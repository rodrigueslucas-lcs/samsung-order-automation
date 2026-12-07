import { expect } from '@playwright/test';
import presentation from './cartPresentation';
import { refreshCommercialCart } from './dstCartPromotions';

export function controlledQuantity(model, sku) {
  if (!Array.isArray(model.entries) || model.entries.length !== 1 || model.entries[0].product.code !== sku || model.entries[0].giveAway === true || !Number.isInteger(model.entries[0].quantity) || model.entries[0].quantity < 1 || model.entries[0].quantity > 10) throw new Error('DST_QUANTITY_CLEAN_SINGLE_PRODUCT_REQUIRED');
  return model.entries[0].quantity;
}

export function nativeQuantityRemovalDialog(page) {
  const title = /^¿?Eliminar (?:producto|produto) del carrito\??$/i;
  const semantic = page.getByRole('dialog').or(page.getByRole('alertdialog')).filter({ hasText: /¿?Eliminar (?:producto|produto) del carrito\??/i });
  const native = page.getByText(title).filter({ visible: true })
    .locator("xpath=ancestor::*[.//button[normalize-space()='Sí' or normalize-space()='Si' or normalize-space()='Sí, eliminar' or normalize-space()='Si, eliminar']][1]");
  return semantic.or(native).filter({ visible: true });
}

export async function runCompleteQuantity(page, cart, config, entry) {
  let model = await refreshCommercialCart(page, cart, config, entry);
  const initial = controlledQuantity(model, cart.sku);
  if (initial === 10) throw new Error('DST_QUANTITY_INCREASE_CAPACITY_REQUIRED');
  for (const [name, wanted] of [['+', initial + 1], ['-', initial]]) {
    const item = await presentation.findCartItemBySku(page, cart.sku);
    const quantity = item.getByRole('textbox', { name: 'Quantity', exact: true });
    await item.getByRole('button', { name, exact: true }).click();
    await cart.waitForQuantityValue(quantity, String(wanted));
    if (entry.quantityMessages) await expect(page.getByText(/^Product quantity has been updated[.!]?$/i).filter({ visible: true }).first()).toBeVisible();
    model = await refreshCommercialCart(page, cart, config, entry);
    expect(controlledQuantity(model, cart.sku), 'Native quantity must persist after a fresh GET').toBe(wanted);
  }
  const item = await presentation.findCartItemBySku(page, cart.sku);
  await item.getByRole('button', { name: /^Remove$|^Eliminar$/i }).click();
  // Reuse the existing native CartPage removal surface and confirmation copy.
  const dialog = nativeQuantityRemovalDialog(page);
  await expect(dialog.first()).toBeVisible({ timeout: 30000 });
  await expect(dialog).toHaveCount(1);
  const confirm = dialog.getByRole('button', { name: /^S[ií](?:,\s*eliminar)?$/i });
  await expect(confirm).toHaveCount(1); await expect(confirm).toBeEnabled();
  const entryNumber = model.entries[0].entryNumber;
  if (!Number.isInteger(entryNumber) || entryNumber < 0) throw new Error('DST_NATIVE_CART_ENTRY_NUMBER_REQUIRED');
  const site = entry.store === 'EPP' ? config.program : entry.market.toLowerCase();
  const origin = `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`;
  const mutation = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'DELETE' && url.origin === origin && url.pathname === `/tokocommercewebservices/v2/${site}/users/current/carts/current/entries/${entryNumber}`;
  }, { timeout: 60000 });
  const [response] = await Promise.all([mutation, confirm.click()]); // One native confirmation, no API delete or replay.
  if (!response.ok() || await response.finished()) throw new Error('DST_NATIVE_CART_REMOVE_REJECTED: inspect the cart; no second confirmation.');
  if (entry.quantityMessages) await expect(page.getByText(/^Product has been removed from\s*your\s*cart[.!]?$/i).filter({ visible: true }).first()).toBeVisible();
  await expect(dialog).toBeHidden();
  const removed = await refreshCommercialCart(page, cart, config, entry);
  expect(removed.entries).toHaveLength(0);
  await expect(page.getByRole('main').getByRole('textbox', { name: 'Quantity', exact: true }).filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('button', { name: /^Remove$|^Eliminar$/i }).filter({ visible: true })).toHaveCount(0);
}
