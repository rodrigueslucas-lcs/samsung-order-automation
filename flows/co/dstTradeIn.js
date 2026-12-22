import { chromium, expect, test } from '@playwright/test';
import co from '../../config/markets/co';
import ProductPage from '../../pages/ProductPage';
import contract from '../../utils/coDstTradeIn.cjs';
import lanes from '../../utils/preqa2MarketLanes.cjs';
import evidence from '../../reporting/evidence/evidenceContext';
import { assertDstCommerceAvailable, withDstRegistered } from '../smb/dstQuickWins';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

const { pdpId, cartId } = contract;
const offer = 'Estreno y Entrego';
const device = /Galaxy A54 5G\s*[,|]?\s*256\s?GB/i;
const amount = /\$\s*([1-9]\d{0,2}(?:\.\d{3})+)/;

async function readCart(page, config) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return r.request().method() === 'GET' && contract.apis.includes(url.origin) &&
        url.pathname === contract.current + 'current' && r.request().frame() === page.mainFrame();
    }, { timeout: 60000 }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  await expect(page).toHaveURL(config.cartUrl.href);
  if (response.status() !== 200) throw Error('CO_TRADE_CART_READ_FAILED');
  return response.json();
}

async function protect(page, id, config) {
  const gate = contract.guard(id, config);
  await page.route('**/*', route => {
    const req = route.request();
    return gate.allow(req, req.isNavigationRequest() && req.frame() === page.mainFrame())
      ? route.fallback() : route.abort('blockedbyclient');
  });
  return gate;
}

async function begin(page, config, gate) {
  const empty = await readCart(page, config);
  gate.verify();
  gate.bind(empty);
  await expect(page.getByRole('main').getByText(/carrito.*vac[ií]o|no hay productos/i).first())
    .toBeVisible({ timeout: 40000 });
  return empty.code;
}

async function once(page, gate, action, entry) {
  gate.verify();
  const armed = gate.arm(entry);
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request() === armed.request, { timeout: 60000 }),
    action(),
  ]);
  if (!response.ok() || await response.finished()) throw Error('CO_TRADE_WRITE_UNPROVEN_NO_RETRY');
  gate.verify();
}

// Keep the test identifier out of locator text, step
// names, error strings and screenshots, including when the field is replaced.
async function identify(input, imei) {
  try {
    await input.evaluate((el, value) => {
      if (!(el instanceof HTMLInputElement) || el.value || el.disabled || el.readOnly) throw Error();
      el.focus();
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.blur();
    }, imei, { timeout: 30000 });
  } catch {
    throw Error('BLOCKED: CO_TRADE_DEVICE_FIELD_REQUIRED');
  }
}

async function deviceQuote(container) {
  await expect.poll(async () => {
    const text = await container.innerText();
    return device.test(text) && amount.test(text);
  }, { timeout: 30000, message: 'A54 5G 256GB and its COP valuation are required' }).toBe(true);
  return (await container.innerText()).match(amount)[1];
}

async function conditions(dialog, pdp) {
  const choices = pdp ? dialog.locator('label:visible').filter({ hasText: /^S[ií]$/i })
    : dialog.getByRole('radio', { name: /^S[ií]$/i });
  await expect(choices).toHaveCount(3, { timeout: 30000 });
  for (const choice of await choices.all()) {
    if (pdp) await choice.click();
    else {
      await choice.locator('..').locator('.mat-mdc-radio-touch-target').click();
      await expect(choice).toBeChecked();
    }
  }
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
}

export async function cartQuote(page, imei = process.env.CO_TRADE_IN_IMEI) {
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await expect(dialog).toContainText(offer);
  await dialog.getByText(/^smartphone$/i).click();
  await dialog.getByText(/^samsung$/i).click();
  await dialog.getByText(/^Samsung Galaxy A54 5G$/i).filter({ visible: true }).click();
  await dialog.getByText(/^256\s?GB$/i).filter({ visible: true }).click();
  const next = dialog.getByRole('button', { name: 'Continuar', exact: true });
  await next.click();
  await expect(dialog.getByText(/ingresa el imei o el serial/i)).toBeVisible();
  const price = await deviceQuote(dialog);
  await identify(dialog.getByRole('textbox'), imei);
  await expect(next).toBeEnabled({ timeout: 30000 });
  await next.click();
  await conditions(dialog, false);
  if (await deviceQuote(dialog) !== price) throw Error('CO_TRADE_QUOTE_CHANGED');
  await dialog.getByRole('checkbox').check();
  return { price, finish: dialog.getByRole('button', { name: 'Finalizar', exact: true }) };
}

async function pdpQuote(page, imei) {
  const banner = page.locator('.nv16-country-selector__continue')
    .getByRole('button', { name: 'Continuar', exact: true });
  if (await banner.isVisible()) await banner.click();
  const panel = page.locator('.product__tradein_option:visible');
  // The default FE and S26 can be marked Not for Sale. Stay on this PDP.
  await page.waitForLoadState('load');
  const unavailable = page.getByRole('button', { name: 'Not for Sale', exact: true });
  const variants = [/^Galaxy S26 Pantalla/, /^Negro$/, /^512 GB/, /^Galaxy S26\+ Pantalla/, /^Negro$/];
  for (const name of variants) {
    if (await panel.isVisible() || !await unavailable.isVisible()) break;
    const option = page.getByRole('radio', { name });
    if (!await option.isVisible() || !await option.isEnabled() || await option.isChecked()) continue;
    const oldSku = (await page.locator('body').innerText()).match(/\bSM-[A-Z0-9]+LTC\b/)?.[0];
    if (!oldSku) break;
    await option.press('Space');
    await expect(option).toBeChecked({ timeout: 15000 });
    await expect(page.locator('body')).not.toContainText(oldSku, { timeout: 15000 });
    await expect(panel.or(unavailable).first()).toBeVisible({ timeout: 15000 });
  }
  if (!await panel.isVisible() && await unavailable.isVisible()) {
    throw Error('BLOCKED: CO_TRADE_PDP_NOT_FOR_SALE');
  }
  await expect(panel).toContainText(offer, { timeout: 45000 });
  const codes = [...new Set((await page.locator('body').innerText()).match(/\bSM-[A-Z0-9]+LTC\b/g) || [])];
  if (codes.length !== 1) throw Error('BLOCKED: CO_TRADE_SINGLE_VISIBLE_PDP_SKU_REQUIRED');
  await panel.locator('a.js-tradein-popup').click();
  const step = page.locator('section.trade-in-popup-v3 .trade-in-popup-v3__step--show:visible');
  await step.locator('label').filter({ hasText: /^SMARTPHONE$/i }).click();
  for (const option of [/^Samsung\s+Descuento/i, /^(?:Samsung )?Galaxy A54 5G\s+Descuento/i, /^256\s?GB\s+Descuento/i]) {
    await step.locator('a:visible').filter({ hasText: option }).click();
  }
  await step.getByRole('button', { name: 'Continuar', exact: true }).click();
  await conditions(step, true);
  await expect(step.locator('.trade-in-popup-v3__imei')).toBeVisible({ timeout: 30000 });
  const price = await deviceQuote(step);
  await identify(step.locator('input.text-field-v2__input:visible'), imei);
  await expect(step.getByText('Correcto', { exact: true })).toBeVisible({ timeout: 30000 });
  await step.locator('label.checkbox-v2__label:visible').click();
  await expect(step.locator('input.checkbox-v2__input:visible')).toBeChecked();
  await step.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect.poll(() => step.count(), { timeout: 30000 }).toBe(0);
  if (await deviceQuote(panel) !== price) throw Error('CO_TRADE_QUOTE_CHANGED');
  await expect(panel.getByText('Eliminar', { exact: true })).toBeVisible();
  return { price, sku: codes[0] };
}

export async function verifyCoTradePresentation(page, sku, price, { requireDelete }) {
  const main = page.getByRole('main');
  await expect(main.getByText(sku, { exact: true })).toBeVisible({ timeout: 30000 });
  const service = main.getByRole('heading', { name: offer, exact: true }).locator('..');
  if (await deviceQuote(service) !== price) throw Error('CO_TRADE_CART_QUOTE_MISMATCH');
  if (requireDelete) {
    const remove = main.getByRole('button', { name: /^(?:Remove|Eliminar) Estreno y Entrego$/i });
    await expect(remove).toBeEnabled();
    await expect(remove.locator('mat-icon[svgicon="icon-regular-action-remove"] svg')).toBeVisible();
  }
}

async function prove(page, info, config, gate, id, code, sku, price, entry) {
  const cart = await readCart(page, config);
  const proof = contract.proveService(cart, code, sku, entry);
  await verifyCoTradePresentation(page, sku, price, { requireDelete: id === cartId });
  gate.verify();
  evidence.recordBusinessEvidence(info, { suite: 'DST', market: 'CO', store: 'BASE_STORE', environment: 'S2',
    zephyrId: id, ...proof, quoteMatched: true, ...(id === cartId ? { deleteIconVisible: true } : {}) });
}

export async function verifyCoCartTrade(browser, info) {
  const config = co.getCoQstConfig({ ...process.env, CO_QST_SKU: process.env.CO_QST_SKU || contract.cartSku });
  const imei = contract.scope(cartId, info, config);
  await withDstRegistered(browser, info, 'CO', cartId, async ({ page }) => {
    const gate = await protect(page, cartId, config);
    const code = await begin(page, config, gate);
    const product = new ProductPage(page, { setupUrl: null, sku: config.sku,
      pdpUrl: config.pdpUrl.href, cartUrl: config.cartUrl.href });
    await test.step('Add one phone and prove its native Trade-in offer', async () => {
      await once(page, gate, () => product.addConfiguredPdpToCart({ waitForCartMutation: true }));
    });
    const entry = contract.requireOffer(await readCart(page, config), code, config.sku);
    gate.assess();
    await page.getByRole('main').locator('button[data-an-la="add service:trade-in"]').click();
    const { price, finish } = await test.step('Assess the approved A54 from the cart', () => cartQuote(page, imei));
    await once(page, gate, () => finish.click(), entry);
    await test.step('Verify the reloaded service and its delete icon without deleting it',
      () => prove(page, info, config, gate, cartId, code, config.sku, price, entry));
  });
}

export async function verifyCoPdpTrade(info) {
  const config = co.getCoQstConfig();
  const imei = contract.scope(pdpId, info, config);
  await assertDstCommerceAvailable(config);
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9223', { timeout: 60000 });
  const wmc = browser.contexts()[0];
  const home = await lanes.findMarketLane(wmc, 'co');
  if (!home || !lanes.isMarketRoute(home.url(), 'co')) throw Error('BLOCKED: CO_TRADE_PREQA2_LANE_REQUIRED');
  // Keep the operator's identity and S2 cart out of this guest test.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const host = new URL(contract.pdp).hostname;
    await context.addCookies((await wmc.cookies(contract.pdp)).filter(c => c.domain.replace(/^\./, '') === host));
    const page = await context.newPage();
    const gate = await protect(page, pdpId, config);
    await verifyDstGuestIdentity(page, config, 'CO');
    const code = await begin(page, config, gate);
    await page.goto(contract.pdp, { waitUntil: 'domcontentloaded', timeout: 75000 });
    await expect(page).toHaveURL(contract.pdp);
    gate.assess();
    const { sku, price } = await test.step('Confirm Estreno y Entrego on the CO PDP', () => pdpQuote(page, imei));
    const add = page.locator('a.add-to-cart-btn:visible').filter({ hasText: /Comprar ahora/i });
    await once(page, gate, () => add.click());
    await expect(page).toHaveURL(config.cartUrl.href, { timeout: 60000 });
    await prove(page, info, config, gate, pdpId, code, sku, price);
  } finally {
    await context.close();
  }
}
