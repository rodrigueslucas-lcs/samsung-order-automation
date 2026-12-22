import { chromium, expect, test } from '@playwright/test';
import mx from '../../utils/mxConfig';
import variant from '../../utils/mxClassicBcPdp.cjs';
import trade from '../../utils/mxDstPdpTrade.cjs';
import lanes from '../../utils/preqa2MarketLanes.cjs';
import pilot from '../../utils/dstPilot.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

async function readCart(page, config) {
  const target = config.cartUrl.href;
  const [response] = await Promise.all([
    page.waitForResponse(r => page.url() === target && r.request().frame() === page.mainFrame() &&
      trade.operation(r.request().method(), r.url()) === 'read', { timeout: 60000 }),
    page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  await expect(page).toHaveURL(target);
  expect(response.status()).toBe(200);
  return response.json();
}

async function openGalaxyCanje(page) {
  const response = await page.goto(trade.pdp, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (response?.status() !== 200 || page.url() !== trade.pdp ||
      /please login through WMC/i.test(await page.locator('body').innerText())) {
    throw Error('BLOCKED: MX_PDP_TRADE_BUYING_TOOL_REQUIRED');
  }
  const { add } = await variant.prepareMxUltraBcPdp(page, trade.sku);
  const offer = page.locator('.product__tradein_option:visible').filter({ hasText: /Galaxy Canje/i });
  await expect(offer).toHaveCount(1, { timeout: 30000 });
  await offer.locator('a.js-tradein-popup:visible').click();
  const dialog = page.locator('section.trade-in-popup-v3 .trade-in-popup-v3__step--show:visible');
  await expect(dialog).toHaveCount(1, { timeout: 30000 });
  const category = dialog.locator('label:visible').filter({ hasText: /^\s*Smartphone\s*$/i });
  if (await category.isVisible()) await category.click();
  // Use the same controlled device as the MX cart Galaxy Canje scenario.
  for (const option of [/^Samsung\b/i, /^GALAXY A01 CORE\b/i, /^16\s*GB\b/i, /^Red\b/i]) {
    const choice = dialog.locator('a:visible').filter({ hasText: option });
    await expect(choice).toHaveCount(1, { timeout: 15000 });
    await choice.click();
  }
  await expect(dialog).toContainText(/Samsung\s*\|\s*GALAXY A01 CORE\s*\|\s*16\s*GB\s*\|\s*Red/i);
  const next = dialog.getByRole('button', { name: 'Continuar', exact: true });
  await next.click();
  const yes = dialog.locator('label:visible').filter({ hasText: /^\s*S[ií]\s*$/i });
  await expect(yes).toHaveCount(1);
  await yes.click();
  await next.click();
  await expect(dialog.locator('.trade-in-popup-v3__imei')).toBeVisible({ timeout: 30000 });
  return { add, offer, dialog };
}

async function confirmGalaxyCanje(dialog, offer) {
  const field = dialog.locator('input.text-field-v2__input:visible');
  await expect(field).toBeEditable();
  // Keep the protected QA identifier out of Playwright action names and attachments.
  await field.evaluate((input, value) => {
    input.focus();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.blur();
  }, process.env.MX_TRADE_IN_IMEI);
  await expect(dialog.getByText(/El IMEI es válido|^Correcto$/i)).toBeVisible({ timeout: 30000 });
  const consent = dialog.locator('input.checkbox-v2__input');
  await expect(consent).not.toBeChecked();
  await dialog.locator('label.checkbox-v2__label:visible').click();
  await expect(consent).toBeChecked();
  await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(dialog).toHaveCount(0, { timeout: 30000 });
  await expect(offer).toContainText(/GALAXY A01 CORE/i);
  await expect(offer).toContainText(/Eliminar/i);
}

export async function verifyMxPdpTradeIn(info) {
  const config = mx.getMxConfig();
  trade.assertScope(info, config);
  const browser = await chromium.connectOverCDP(process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223');
  const page = await lanes.findMarketLane(browser.contexts()[0], 'mx');
  if (page?.url() !== trade.home) throw Error('BLOCKED: MX_PREQA2_IDLE_NAMED_TAB_REQUIRED');
  const navigation = [trade.home, trade.pdp, config.bootstrapUrl.href, config.baseUrl.href, config.cartUrl.href];
  const gate = trade.createGate();
  const guard = route => {
    const request = route.request(), url = new URL(request.url());
    if ((request.isNavigationRequest() && request.frame() === page.mainFrame() &&
        !navigation.includes(url.origin + url.pathname)) || pilot.isFinancialSubmission(request.method(), request.url()) ||
        /account\.samsung\.com|storedomain\/setdata/i.test(request.url())) return route.abort('blockedbyclient');
    if (url.pathname.includes('/tokocommercewebservices/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method()) &&
        (request.frame() !== page.mainFrame() || page.url() !== trade.pdp ||
          !gate.consume(trade.operation(request.method(), request.url())))) return route.abort('blockedbyclient');
    return route.fallback();
  };
  await page.route('**/*', guard);
  try {
    const code = await test.step('Prove anonymous MX guest identity and an empty cart', async () => {
      await verifyDstGuestIdentity(page, config, 'MX');
      return trade.emptyCart(await readCart(page, config));
    });
    const { add, offer, dialog } = await test.step('Select Galaxy Canje on the S25 Ultra PDP', async () => {
      gate.startQuestions();
      return openGalaxyCanje(page);
    });
    const observe = action => page.waitForResponse(r => r.request().frame() === page.mainFrame() &&
      trade.operation(r.request().method(), r.url()) === action, { timeout: 45000 });
    await test.step('Validate the device and confirm the trade-in on the PDP', async () => {
      gate.startAssessment();
      const [response] = await Promise.all([observe('assessment'), confirmGalaxyCanje(dialog, offer)]);
      if (!response.ok() || await response.finished()) throw Error('MX_PDP_TRADE_ASSESSMENT_UNPROVEN');
    });
    await test.step('Add the configured device once and continue without accessories', async () => {
      await expect(add).toHaveAttribute('data-modelcode', trade.sku);
      await expect(add).toBeEnabled();
      gate.startAdd();
      const [response] = await Promise.all([observe('add'), add.click()]);
      if (!gate.added() || !response.ok() || await response.finished()) throw Error('MX_PDP_TRADE_ADD_UNPROVEN');
      await expect(page.getByRole('heading', { name: 'Increíbles complementos', exact: true })).toBeVisible();
      await page.getByRole('link', { name: 'Continuar con la compra', exact: true }).click();
      await expect(page).toHaveURL(config.cartUrl.href, { timeout: 60000 });
    });
    await test.step('Reload and verify the linked Galaxy Canje and positive credit on the original cart', async () => {
      const proof = trade.verifyCart(await readCart(page, config), code);
      const main = page.getByRole('main');
      await expect(main.getByText(trade.sku, { exact: true })).toBeVisible();
      await expect(main.getByRole('button', { name: /^(Remove|Eliminar) Galaxy Canje$/i })).toBeEnabled();
      const credit = /Tu Galaxy Canje se ha aplicado con éxito\.?\s*-\s*(\$[\d,]+\.\d{2})/i;
      await expect(main).toContainText(credit);
      const amount = (await main.innerText()).match(credit)?.[1];
      expect(Number(amount?.slice(1).replaceAll(',', ''))).toBeGreaterThan(0);
      await expect(main).toContainText(amount + ' por valor de Galaxy Canje han sido aplicados');
      await info.attach('MX Galaxy Canje from PDP', {
        contentType: 'application/json', body: JSON.stringify({ ...proof, amount, fromPdp: true, submitted: false }),
      });
    });
  } finally {
    gate.close();
    if (!page.isClosed()) {
      try { await page.goto(trade.home, { waitUntil: 'domcontentloaded', timeout: 45000 }); }
      finally { await page.unroute('**/*', guard); }
    }
  }
}
