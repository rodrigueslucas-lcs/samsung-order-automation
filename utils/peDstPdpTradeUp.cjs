const { shop, api, smbApi, site } = require('./peDstPdpTrade.cjs');
const { expect } = require('@playwright/test');

const sku = 'UN65DU8200GXPE';
const home = 'https://p6-pre-qa2.samsung.com/pe/';
const pdp = home + 'tvs/uhd-4k-tv/du8200-65-inch-crystal-uhd-4k-tizen-os-smart-tv-un65du8200gxpe/';

function assertScope(info, config, env = process.env) {
  if (!info.title.startsWith('SAM-25073 ') || info.retry || info.repeatEachIndex ||
      config.market !== 'PE' || config.environment !== 'S2' || config.baseUrl.href !== shop + '/pe/' ||
      config.cartUrl.href !== shop + '/pe/cart' || config.setupUrl.href !== shop + '/getcookie.html' ||
      env.TEST_MARKET !== 'PE' || env.TEST_STORE !== 'BASE_STORE' || env.TEST_SUITE !== 'DST' ||
      env.DST_ENVIRONMENT !== 'S2' || env.DST_PRIORITY !== 'P2' || env.DST_DIRECT_ORDER_ID ||
      [env.ALLOW_PAYMENT_SUBMIT, env.ALLOW_ORDER_SUBMIT, env.ALLOW_PROFILE_WRITE,
        env.ALLOW_REWARDS_REDEEM, env.ALLOW_CRONJOB_RUN].some(v => v === '1')) {
    throw Error('PE_PDP_TRADE_UP_REQUIRES_GUEST_S2');
  }
}

function emptyCart(cart) {
  if (!cart?.code || !Array.isArray(cart.entries) || cart.entries.length || cart.totalUnitCount > 0 ||
      cart.externalServiceEntries?.length || cart.appliedVouchers?.length || cart.hasTradeIn || cart.hasTradeUp) {
    throw Error('BLOCKED: PE_PDP_TRADE_UP_EXISTING_OR_UNKNOWN_CART_PRESERVED');
  }
  return cart.code;
}

function operation(method, value) {
  if (method !== 'POST') return null;
  const url = new URL(value);
  if (url.origin === api && /^\/tokocommercewebservices\/v2\/pe\/[^/]+\/assessment\/TRADE_UP$/.test(url.pathname)) {
    return 'questions';
  }
  if ([shop, smbApi].includes(url.origin) && url.pathname === site + 'users/current/carts/current/assessment/TRADE_UP/json') {
    return 'assessment';
  }
  if ([api, smbApi].includes(url.origin) && url.pathname === site + 'addToCart/multi/') return 'add';
  return null;
}

function quote(text) {
  const prices = [...text.matchAll(/S\/\s*([0-9]+(?:,[0-9]{3})*\.[0-9]{2})(?![0-9])/gi)];
  const amount = Number(prices[0]?.[1].replaceAll(',', ''));
  if (prices.length !== 1 || !Number.isFinite(amount) || amount <= 0) throw Error('PE_PDP_ECOCANJE_QUOTE_REQUIRED');
  return amount;
}

// The visible label opens the TV dialog. Keyboard activation on the hidden
// radio does not trigger the same action on this buying tool.
async function selectEcocanje(page, panel) {
  const yes = panel.locator('input[an-la="trade-up:yes"]');
  await expect(yes).toBeEnabled();
  const label = panel.locator('label[for="' + await yes.getAttribute('id') + '"]');
  await expect(label).toContainText(/Sí/i);
  await label.click();
  const dialog = page.locator('[role="dialog"]:visible').filter({
    has: page.locator('.vd-trade-in-popup__step:visible'),
  });
  await expect(dialog).toContainText(/programa de Ecocanje/i, { timeout: 30000 });
  for (const [index, value] of ['OLED TVs', 'Samsung'].entries()) {
    const menu = dialog.locator('.menu__select-field:visible').nth(index);
    await menu.click();
    const option = dialog.getByText(value, { exact: true }).filter({ visible: true })
      .and(page.locator(':not(.menu__select-field):not(.menu__select-field *)'));
    await option.first().click();
    await expect(menu).toHaveText(value);
  }
  const next = dialog.getByRole('button', { name: 'Continuar', exact: true });
  await next.click();
  await expect(dialog).toContainText(/número de serie.*opcional/i);
  await next.click();
  await expect(dialog).toContainText(/Descuento por Ecocanje/i);
  await expect(dialog).toContainText(/Samsung OLED TVs/i);
  const amount = quote(await dialog.innerText());
  const terms = dialog.locator('input#chkTuTncAgree');
  await expect(terms).not.toBeChecked();
  await dialog.getByText(/He leído y acepto/i).filter({ visible: true }).click();
  await expect(terms).toBeChecked();
  await dialog.getByRole('button', { name: 'Agregar descuento', exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30000 });
  const applied = page.locator('.result-trade-in:visible .option-result__text')
    .filter({ hasText: /Descuento Ecocanje/i });
  await expect(applied).toBeVisible({ timeout: 30000 });
  if (quote(await applied.innerText()) !== amount) throw Error('PE_PDP_TRADE_UP_CHANGED_QUOTE');
  return amount;
}

function verifyCart(cart, code, discount) {
  const line = cart?.entries?.[0];
  const selected = line?.selectedAddedServices?.[0];
  const linked = cart?.externalServiceEntries?.[0];
  const serviceSku = selected?.serviceProduct?.code;
  if (!code || cart?.code !== code || cart.entries?.length !== 1 ||
      line?.product?.code !== sku || line.quantity !== 1 || line.giveAway || line.isServiceEntry ||
      !Number.isInteger(line.entryNumber) || line.entryNumber < 0 || cart.hasTradeIn || cart.appliedVouchers?.length ||
      line.selectedAddedServices?.length !== 1 || cart.externalServiceEntries?.length !== 1 ||
      selected?.serviceType !== 'TRADE_UP' || linked?.serviceType !== 'TRADE_UP' ||
      typeof serviceSku !== 'string' || !serviceSku.trim() || linked.serviceProduct?.code !== serviceSku ||
      selected.quantity !== 1 || linked.quantity !== 1 || linked.orderEntry?.entryNumber !== line.entryNumber ||
      linked.orderEntry?.product?.code !== sku || !Number.isFinite(discount) || discount <= 0 ||
      linked.discountAmount?.currencyIso !== 'PEN' || linked.discountAmount?.value !== discount ||
      cart.totalPrice?.currencyIso !== 'PEN' || !Number.isFinite(cart.totalPrice.value) || cart.totalPrice.value <= 0) {
    throw Error('PE_PDP_TRADE_UP_LINKED_DISCOUNT_UNPROVEN');
  }
  return { sku, serviceSku, service: 'TRADE_UP', currency: 'PEN', discount, quantity: 1, persisted: true };
}

module.exports = { sku, home, pdp, assertScope, emptyCart, operation, quote, selectEcocanje, verifyCart };
