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

// DU8200 uses the generic trade-in popup shell for its distinct Trade-up
// action. Use PE's existing Ecocanje test device and synthetic serial.
async function selectEcocanje(page, panel) {
  const yes = panel.locator('input[an-la="trade-up:yes"]');
  await expect(yes).toBeEnabled();
  await yes.press('Space');
  const dialog = page.locator('.trade-in-popup:visible');
  await expect(dialog).toHaveCount(1, { timeout: 30000 });
  const next = dialog.locator('.trade-in-popup__btn-continue:visible');
  const advance = async () => {
    await expect(next).toHaveCount(1);
    await expect(next).not.toHaveClass(/\bcta--disabled\b/);
    await expect(next).toBeEnabled();
    await next.click();
  };
  for (const value of ['OLED TVs', 'Samsung']) {
    const choice = dialog.getByText(value, { exact: true }).filter({ visible: true });
    await expect(choice).toHaveCount(1, { timeout: 15000 });
    await choice.click();
  }
  await advance();
  await expect(dialog).toContainText(/n[uú]mero de serie/i);
  await dialog.getByRole('textbox').fill('QATESTPE0001');
  await advance();
  await expect(dialog).toContainText(/Descuento por Ecocanje/i);
  await expect(dialog).toContainText(/Samsung OLED TVs/i);
  const amount = quote(await dialog.innerText());
  const terms = dialog.getByRole('checkbox', { name: /Ecocanje/i });
  await expect(terms).not.toBeChecked();
  await terms.check();
  await expect(terms).toBeChecked();
  await advance();
  await expect(dialog).toHaveCount(0, { timeout: 30000 });
  const applied = panel.locator('.result-trade-in:visible');
  await expect(applied).toContainText(/Samsung OLED TVs/i);
  await expect(panel.locator('.remove-trade-in-result:visible')).toHaveCount(1);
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
