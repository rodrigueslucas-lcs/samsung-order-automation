const { expect } = require('@playwright/test');
const { watchAddressReads } = require('../../utils/dstAddressContracts.cjs');
const { clCareEvidence: linkedCare } = require('../cl/careFlows.cjs');
const vip = require('../../utils/peDstEppCart.cjs');

function quoteFromPlan(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const labels = lines.filter(line => /^SC\+:/i.test(line));
  const codes = lines.filter(line => /^P-[A-Z0-9-]+$/.test(line));
  const prices = lines.filter(line => /^S\/\s*(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(line));
  if (labels.length !== 1 || codes.length !== 1 || prices.length !== 1) throw Error('PE_CARE_QUOTE_AMBIGUOUS');
  const price = Number(prices[0].replace(/[S/,\s]/g, ''));
  if (!(price > 0)) throw Error('PE_CARE_INVALID_QUOTE');
  return { label: labels[0], planSku: codes[0], price };
}

function provePeCare(cart, sku, quote, initial) {
  const proof = linkedCare(cart, { sku, planSku: quote.planSku });
  const phone = cart.entries.find(e => e.product?.code === sku && !e.isServiceEntry);
  const prices = [initial, cart.totalPrice, ...cart.entries.map(e => e.totalPrice)];
  if (cart.entries.length !== 2 || prices.some(p => p?.currencyIso !== 'PEN' || !Number.isFinite(p.value)) ||
      proof.servicePrice !== quote.price || phone.totalPrice.value !== initial.value ||
      Math.round(proof.total * 100) !== Math.round(initial.value * 100) + Math.round(quote.price * 100)) {
    throw Error('PE_CARE_CART_PRICE_MISMATCH');
  }
  return { ...proof, currency: 'PEN' };
}

async function addPeCare(page, cfg) {
  const host = { S1: 'stg.shop.samsung.com', S2: 'stg2.shop.samsung.com' }[cfg.environment];
  if (!host || cfg.cartUrl.href !== 'https://' + host + '/pe/cart' ||
      new URL(page.url()).origin !== cfg.cartUrl.origin || new URL(page.url()).pathname !== '/pe/cart') {
    throw Error('PE_CARE_STAGING_CART_REQUIRED');
  }
  const api = 'https://' + cfg.environment.toLowerCase() + '-smb-api-cdn.ecom-stg.samsung.com/tokocommercewebservices/v2/pe/';
  async function readCart() {
    const reads = watchAddressReads(page, cfg, { market: 'PE', store: 'BASE_STORE' });
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      return await reads.read('cart');
    } finally {
      reads.stop();
    }
  }

  const before = await readCart();
  return applyCare(page, cfg, before, readCart, api, url =>
    url.startsWith(api + 'users/current/carts/') && /\/entries\/\d+\/services$/.test(url));
}

async function addPeEppCare(page, cfg, info, before, readCart) {
  vip.assertScope(cfg, info, 'SAM-25120');
  await expect(page).toHaveURL(cfg.cartUrl.href);
  vip.checkSource(before, cfg.sku, before.code);
  return applyCare(page, cfg, before, readCart, vip.api, url => vip.matchesCartAction(url, before, 'service'));
}

async function applyCare(page, cfg, before, readCart, api, matchesService) {
  function observe(method, match) {
    const response = page.waitForResponse(r => {
      const u = new URL(r.url());
      return r.request().method() === method && match(u.origin + u.pathname);
    }, { timeout: 60000 });
    response.catch(() => {});
    return response;
  }

  expect(before.entries).toHaveLength(1);
  const [source] = before.entries;
  expect(source.product.code).toBe(cfg.sku);
  expect(source.quantity).toBe(1);
  expect(source.selectedAddedServices || []).toHaveLength(0);
  const main = page.getByRole('main');
  const add = main.locator('button[data-an-la="add service:samsung care"]');
  await expect(add).toBeVisible();
  const offer = observe('GET', url => url === api + 'servicesv2/externalService/' + cfg.sku);
  await add.click();
  expect((await offer).status()).toBe(200);
  const dialog = page.getByRole('dialog');
  const plan = dialog.locator('mat-radio-button').filter({ hasText: /SC\+:/i });
  await expect(plan).toHaveCount(1);
  const quote = quoteFromPlan(await plan.innerText());
  await plan.click();
  await expect(plan.locator('input[type="radio"]')).toBeChecked();
  const terms = dialog.getByRole('checkbox', { name: /Samsung Care\+/i });
  if (!await terms.isChecked()) await terms.locator('xpath=ancestor::mat-checkbox[1]').locator('.mdc-checkbox').click();
  await expect(terms).toBeChecked();
  const submit = dialog.getByRole('button', { name: 'Agregar al carrito', exact: true });
  await expect(submit).toBeEnabled();
  const applied = observe('POST', matchesService);
  await submit.click();
  const response = await applied;
  expect(response.status()).toBe(200);
  expect(await response.finished()).toBeNull();
  await expect(dialog).toBeHidden();

  const after = await readCart();
  if (api === vip.api && (after.code !== before.code ||
      after.entries?.find(row => row.product?.code === cfg.sku)?.entryNumber !== source.entryNumber)) {
    throw Error('PE_EPP_CARE_SOURCE_CHANGED');
  }
  const proof = provePeCare(after, cfg.sku, quote, before.totalPrice);
  await expect(main.getByText(cfg.sku, { exact: true })).toBeVisible();
  await expect(main.getByText(quote.label, { exact: true }).first()).toBeVisible();
  const remove = main.getByRole('button', { name: 'Remove Servicios Adicionales', exact: true });
  await expect(remove).toBeEnabled();
  await expect(remove.locator('mat-icon[svgicon="icon-regular-action-remove"]')).toBeVisible();
  return { ...proof, persisted: true, serviceDeleteIcon: true };
}

module.exports = { quoteFromPlan, provePeCare, addPeCare, addPeEppCare };
