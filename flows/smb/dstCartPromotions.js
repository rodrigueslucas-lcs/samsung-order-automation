import { expect } from '@playwright/test';
import { observeCart, priceRow } from './dstQuickWinAssertions';
import presentation from './cartPresentation';
import bogo from '../pe/bogoEvidence.cjs';

const currencies = { MX: 'MXN', PE: 'PEN', CO: 'COP', CL: 'CLP' };

export async function refreshCommercialCart(page, cart, config, entry) {
  const target = new URL(cart.cartUrl);
  await expect(page).toHaveURL(url => url.origin === target.origin && url.pathname === target.pathname);
  const currentRequests = new WeakSet();
  let committed = false;
  const navigation = frame => {
    if (frame !== page.mainFrame()) return;
    const url = new URL(frame.url());
    committed = url.origin === target.origin && url.pathname === target.pathname;
  };
  const requested = request => { if (committed) currentRequests.add(request); };
  const observer = observeCart(page, entry.market, config.environment, {
    ...(entry.store === 'EPP' ? { site: config.program, rootUrl: config.rootUrl } : {}), includeEntries: true,
    acceptRequest: request => currentRequests.has(request),
  });
  page.on('framenavigated', navigation);
  page.on('request', requested);
  try {
    await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
    return await observer.read();
  } finally { page.off('framenavigated', navigation); page.off('request', requested); observer.stop(); }
}

export async function runCartPromotionCase(page, cart, config, entry) {
  if (!currencies[entry.market] || !['BASE_STORE','EPP'].includes(entry.store)) throw new Error('DST_CART_PROMOTION_SCOPE_NOT_REVIEWED');
  let model = await refreshCommercialCart(page, cart, config, entry);
  if (entry.action === 'vat') {
    const tax = model.totalTax;
    if (!tax || tax.currencyIso !== currencies[entry.market] || !Number.isFinite(tax.value) || tax.value < 0) throw new Error('DST_VAT_READBACK_INVALID');
    // PE can render the totals with empty headings until translations arrive after reload.
    const localizedSummary = entry.market === 'PE' && entry.store === 'BASE_STORE';
    await expect(cart.orderSummaryTitle).toBeVisible(localizedSummary ? { timeout: 30000 } : {});
    const panel = cart.orderSummaryTitle.locator('xpath=ancestor::cx-cart-totals-v2[1]');
    await priceRow(panel, /VAT|IGV|IVA|Impuestos?/i, tax);
    return;
  }
  if (entry.action === 'bogo') {
    const proof = bogo.validateBogoCart(model, cart.sku, null, currencies[entry.market]);
    const messages = model.promotions.filter(message => /BOGO|regalo|obsequio|gift|(?:producto|product).*(?:gratis|free)|lleva.*paga|compra.*recibe/i.test(message));
    if (!messages.length) throw new Error('DST_BOGO_PUBLIC_MESSAGE_REQUIRED');
    for (const gift of proof.gifts) {
      const labels = page.getByRole('main').getByText(gift.sku, { exact: true }).filter({ visible: true });
      await expect(labels).toHaveCount(model.entries.filter(row => row.product.code === gift.sku).length);
      const item = await presentation.findCartItemBySku(page, gift.sku);
      await expect(item).toBeVisible();
      await expect(item.getByRole('heading').first()).toBeVisible();
    }
    if (entry.deleteControl) {
      const source = await presentation.findCartItemBySku(page, cart.sku);
      await expect(source.getByRole('button', { name: /^Remove$|^Eliminar$/i })).toBeVisible();
    }
    for (const message of messages) await expect(page.getByText(message, { exact: false }).filter({ visible: true }).first()).toBeVisible();
    return;
  }
  if (entry.action !== 'voucher') throw new Error('DST_CART_PROMOTION_SCOPE_NOT_REVIEWED');
  if (entry.store !== 'BASE_STORE') throw new Error('DST_CART_PROMOTION_SCOPE_NOT_REVIEWED');
  const code = process.env[`DST_${entry.market}_VALID_VOUCHER`];
  if (typeof code !== 'string' || !code.trim() || code === 'INVALID-QA-COUPON-999') throw new Error('DST_APPROVED_VALID_VOUCHER_REQUIRED');
  if (model.vouchers.length) throw new Error('DST_VOUCHER_CLEAN_SOURCE_CART_REQUIRED');
  const main = page.getByRole('main');
  const input = main.getByRole('textbox', { name: /cupones|cup[oó]n|c[oó]digo/i })
    .or(main.getByPlaceholder(/c[oó]digo|cup[oó]n/i)).filter({ visible: true });
  await expect(input).toHaveCount(1);
  const apply = main.getByRole('button', { name: 'Aplicar', exact: true });
  await input.fill(code); await apply.click();
  const success = page.getByText(/(?:cup[oó]n|c[oó]digo|voucher).*(?:aplicad|applied)|(?:aplicad|applied).*(?:cup[oó]n|c[oó]digo|voucher)/i).filter({ visible: true });
  await expect(success.first(), 'Valid voucher must produce its success message').toBeVisible();
  model = await refreshCommercialCart(page, cart, config, entry);
  expect(model.vouchers).toEqual([code]);
  await expect(main.getByText(code, { exact: false }).filter({ visible: true }).first()).toBeVisible();
  const accepted = model;
  await applyInvalidCartVoucher(page, entry, input, apply);
  const rejected = await refreshCommercialCart(page, cart, config, entry);
  expect(rejected.vouchers).toEqual(accepted.vouchers);
  expect(rejected.totalPrice).toEqual(accepted.totalPrice);
  expect(rejected.totalDiscounts).toEqual(accepted.totalDiscounts);
}

export async function applyInvalidCartVoucher(page, entry, input, apply) {
  let invalid = page.getByText(/(?:cup[oó]n|c[oó]digo|voucher).*(?:inv[aá]lid|incorrect|no existe|no es v[aá]lido)|(?:inv[aá]lid|incorrect).*(?:cup[oó]n|c[oó]digo|voucher)/i);
  if (entry.id === 'SAM-24887' && entry.market === 'CO' && entry.store === 'BASE_STORE') {
    // CO reports the rejection as an instruction. A message already on the
    // page before this attempt cannot prove the invalid voucher was rejected.
    invalid = invalid.or(page.getByRole('main').getByText('Ingresa un código válido.', { exact: true }));
    await expect(invalid.filter({ visible: true })).toHaveCount(0);
  }
  await input.fill('INVALID-QA-COUPON-999');
  await apply.click();
  await expect(invalid.filter({ visible: true }).first(), 'Invalid voucher must produce its intended business error').toBeVisible();
}
