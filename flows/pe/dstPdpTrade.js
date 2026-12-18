import { chromium, expect, test } from '@playwright/test';
import pe from '../../config/markets/pe';
import trade from '../../utils/peDstPdpTrade.cjs';
import pilot from '../../utils/dstPilot.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

async function checkCart(page, config, phase) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const u = new URL(r.url());
      return r.request().method() === 'GET' && [trade.api, trade.smbApi].includes(u.origin) &&
        u.pathname === trade.site + 'users/current/carts/current';
    }, { timeout: 60000 }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  await expect(page).toHaveURL(config.cartUrl.href);
  expect(response.status()).toBe(200);
  trade.cartSnapshot(await response.json(), phase);
  if (phase === 'before') {
    await expect(page.getByRole('heading', { name: /carrito.*vac[ií]o|no hay productos/i })).toBeVisible({ timeout: 40000 });
  }
}

async function selectPhone(page) {
  await page.goto(trade.pdp, { waitUntil: 'domcontentloaded', timeout: 75000 });
  await expect(page).toHaveURL(trade.pdp);
  const panel = page.locator('.product__tradein_option:visible');
  await expect(panel).toContainText('Plan Canje Galaxy', { timeout: 45000 });
  const banner = page.getByRole('button', { name: 'Continuar', exact: true }).filter({ visible: true });
  if (await banner.count() === 1 && await banner.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight;
  })) await banner.click();
  await expect(page.locator('body')).toContainText(trade.sku);
  await panel.locator('a.js-tradein-popup').click();
  const dialog = page.locator('section.trade-in-popup-v3 .trade-in-popup-v3__step--show:visible');
  await expect(dialog).toHaveCount(1, { timeout: 30000 });
  await dialog.locator('label').filter({ hasText: 'SMARTPHONE' }).click();
  for (const name of [/^Samsung\s+Descuento/, /^Galaxy S25\s+Descuento/, /^256GB\s+Descuento/]) {
    await dialog.locator('a:visible').filter({ hasText: name }).click({ timeout: 20000 });
  }
  await expect(dialog).toContainText('SMARTPHONE | Samsung | Galaxy S25 | 256GB');
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  const yes = dialog.locator('label:visible').filter({ hasText: /^S[ií]$/i });
  await expect(yes).toHaveCount(3, { timeout: 30000 });
  for (const choice of await yes.all()) await choice.click();
  await dialog.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(dialog.locator('.trade-in-popup-v3__imei')).toBeVisible({ timeout: 30000 });
  await expect(dialog).toContainText('Samsung Galaxy S25 256GB');
  await expect(dialog).toContainText('S/ 1,100.00');
  return { dialog, panel };
}

async function confirmQuote(dialog, panel, imei) {
  // The WMC context is borrowed without tracing. Do not include the device
  // identifier in the Playwright action title, failure context or attachments.
  const input = dialog.locator('input.text-field-v2__input:visible');
  await expect(input).toBeEditable({ timeout: 30000 });
  // The final assessment is triggered by entering the test identifier.
  const [assessment] = await Promise.all([
    dialog.page().waitForResponse(r => trade.operation(r.request().method(), r.url()) === 'assessment', { timeout: 40000 }),
    input.evaluate((el, value) => {
      el.focus();
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.blur();
    }, imei),
  ]);
  expect(assessment.status()).toBe(200);
  await expect(dialog.getByText('Correcto', { exact: true })).toBeVisible({ timeout: 20000 });
  await dialog.locator('label.checkbox-v2__label:visible').click();
  await expect(dialog.locator('input.checkbox-v2__input:visible')).toBeChecked();
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30000 });
  await expect(panel).toContainText('¡Felicitaciones!');
  await expect(panel).toContainText('SMARTPHONE | Samsung Galaxy S25 256GB');
  await expect(panel).toContainText('S/ 1,100.00');
  await expect(panel).toContainText('Eliminar');
}

export async function verifyPePdpTradeIn(info) {
  const config = pe.getPeQstConfig();
  trade.scope(info, config);
  const imei = process.env.PE_TRADE_IN_IMEI;
  if (!/^\d{15}$/.test(imei || '')) throw Error('BLOCKED: PE_TRADE_IN_IMEI_REQUIRED');
  const browser = await chromium.connectOverCDP(process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223', { timeout: 40000 });
  let page;
  let allowAdd = false;
  try {
    page = await browser.contexts()[0].newPage();
    await page.route('**/*', route => {
      const req = route.request();
      const url = new URL(req.url());
      if (req.isNavigationRequest() && req.frame() === page.mainFrame() &&
          ![trade.pdp, config.setupUrl.href, config.baseUrl.href, config.cartUrl.href].includes(url.origin + url.pathname)) {
        return route.abort('blockedbyclient');
      }
      if (pilot.isFinancialSubmission(req.method(), req.url()) || /account\.samsung\.com|storedomain\/setdata/i.test(req.url())) {
        return route.abort('blockedbyclient');
      }
      if (url.pathname.includes('/tokocommercewebservices/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) {
        const operation = trade.operation(req.method(), req.url());
        if (!operation || operation === 'add' && !allowAdd) return route.abort('blockedbyclient');
        if (operation === 'add') allowAdd = false;
      }
      return route.fallback();
    });
    await test.step('Verify anonymous PE S2 identity and an empty cart', async () => {
      await verifyDstGuestIdentity(page, config, 'PE');
      await checkCart(page, config, 'before');
    });
    await test.step('Apply a Galaxy S25 256GB quote from Plan Canje Galaxy on the PreQA2 PDP', async () => {
      const { dialog, panel } = await selectPhone(page);
      await confirmQuote(dialog, panel, imei);
      await info.attach('PDP applied quote', { body: await panel.screenshot(), contentType: 'image/png' });
    });
    await test.step('Add the configured phone once and prove Trade-in in the reloaded S2 cart', async () => {
      const add = page.locator('a.add-to-cart-btn:visible').filter({ hasText: /Comprar ahora/i });
      await expect(add).toHaveCount(1);
      allowAdd = true;
      const [mutation] = await Promise.all([
        page.waitForResponse(r => trade.operation(r.request().method(), r.url()) === 'add', { timeout: 45000 }),
        add.click({ timeout: 30000 }),
      ]);
      expect(mutation.ok()).toBe(true);
      await expect(page).toHaveURL(config.cartUrl.href, { timeout: 60000 });
      await checkCart(page, config, 'after');
      const main = page.getByRole('main');
      const block = main.getByRole('heading', { name: /Plan Canje Galaxy/i }).locator('..')
        .filter({ hasText: /Galaxy S25\s*\|\s*256GB/i });
      await expect(block).toHaveCount(1, { timeout: 45000 });
      await expect(block).toContainText('S/ 1,100.00');
      await expect(main.getByText(trade.sku, { exact: true }).first()).toBeVisible();
      await info.attach('PE Plan Canje applied', { contentType: 'application/json',
        body: JSON.stringify({ sku: trade.sku, product: 'Galaxy S25 256GB', currency: 'PEN', value: 1100,
          cartAddStatus: mutation.status(), reloaded: true, submitted: false }) });
    });
  } finally {
    try { await page?.close(); } finally { await browser.close(); }
  }
}
