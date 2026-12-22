import { chromium, expect, test } from '@playwright/test';
import cl from '../../config/markets/cl';
import lanes from '../../utils/preqa2MarketLanes.cjs';
import trade from '../../utils/clDstPdpTrade.cjs';
import recycle from './recycleFlows.cjs';
import { assertDstCommerceAvailable } from '../smb/dstQuickWins';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

const offer = /Recicla y Ahorra/i;

async function readCart(page, config) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return r.request().method() === 'GET' && r.request().frame() === page.mainFrame() &&
        trade.commerce.includes(url.origin) && url.pathname === trade.current && page.url() === config.cartUrl.href;
    }, { timeout: 60000 }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  await expect(page).toHaveURL(config.cartUrl.href);
  if (response.status() !== 200) throw Error('CL_TRADE_CART_READ_FAILED');
  return response.json();
}

async function selectRadio(dialog, text) {
  const label = dialog.locator('label:visible').filter({ hasText: text });
  await expect(label).toHaveCount(1, { timeout: 30000 });
  const id = await label.getAttribute('for');
  if (!id || !/^[\w:.-]+$/.test(id)) throw Error('CL_TRADE_NATIVE_RADIO_REQUIRED');
  const radio = dialog.locator('input[type=radio][id="' + id + '"]');
  await expect(radio).toBeEnabled();
  if (!await radio.isChecked()) await radio.press('Space');
  await expect(radio).toBeChecked();
}

async function proceed(dialog) {
  const button = dialog.locator('button.trade-in-popup-v3__btn-continue:visible')
    .filter({ hasText: /^\s*Continuar\s*$/i });
  await expect(button).toBeVisible();
  // The CL intro restores the native button but leaves aria-disabled stale.
  // Use its supported keyboard activation and never bypass a disabled button.
  await expect.poll(() => button.evaluate(el => !el.disabled && el.tabIndex >= 0)).toBe(true);
  await button.press('Enter');
}

async function chooseNotebook(page, panel) {
  await panel.locator('a.js-tradein-popup').click();
  const dialog = page.locator('section.trade-in-popup-v3:visible');
  const step = dialog.locator('.trade-in-popup-v3__step--show:visible');
  await expect(step).toContainText(/Cómo funciona Recicla y Ahorra/i, { timeout: 30000 });
  await proceed(dialog);
  await expect(step).toContainText('Evalúa tu dispositivo');
  await selectRadio(dialog, /^\s*S[ií]\s*$/i);
  await proceed(dialog);
  await expect(step).toContainText('Selecciona tu dispositivo');
  await selectRadio(dialog, /^\s*NOTEBOOK\s*$/i);
  for (const option of [/^\s*Samsung\b/i, /^\s*Galaxy Book 3 Ultra 16"/i, /^\s*Otro\s*GB\b/i]) {
    await dialog.locator('a:visible').filter({ hasText: option }).press('Enter', { timeout: 30000 });
  }
  await expect(step).toContainText(recycle.APPROVED_MODEL);
  await expect(step).toContainText(/Otro\s*GB/i);
  await proceed(dialog);
  return { dialog, step };
}

async function confirmService(dialog, step, panel) {
  await expect(step).toContainText(recycle.APPROVED_MODEL, { timeout: 35000 });
  await expect(step).toContainText(/n[uú]mero de serie|serial/i);
  const input = step.locator('input.text-field-v2__input:visible');
  await expect(input).toBeEditable();
  await expect(input).toHaveAttribute('maxlength', '15');
  // Keep the QA serial out of the Playwright action title and attachments.
  await input.evaluate((element, value) => {
    element.focus();
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
    element.blur();
  }, process.env.CL_QST_RECYCLE_SERIAL);
  const checkbox = step.locator('input.checkbox-v2__input');
  await expect(checkbox).not.toBeChecked();
  await step.locator('label.checkbox-v2__label:visible').click({ timeout: 30000 });
  await expect(checkbox).toBeChecked();
  const apply = step.getByRole('button', { name: 'Agregar', exact: true });
  await expect(apply).toBeEnabled({ timeout: 30000 });
  await apply.click();
  await expect(dialog).toBeHidden({ timeout: 30000 });
  await expect(panel).toContainText(recycle.APPROVED_MODEL);
  await expect(panel.getByText('Eliminar', { exact: true })).toBeVisible();
}

async function addOnce(page, gate) {
  let button = page.locator('a.add-to-cart-btn:visible');
  await expect(button).toHaveAttribute('data-modelcode', trade.sku);
  // The buying tool requires a Care+ choice even for a Trade-in only cart.
  const care = page.locator('.s-option-care:visible');
  if (await care.isVisible()) {
    const none = care.getByText('Ninguno', { exact: true });
    await none.click();
    await expect(button).toHaveAttribute('canaddtocart', 'true', { timeout: 30000 });
  }
  // The first Continuar opens the accessory step.
  if ((await button.innerText()).trim() === 'Continuar') {
    await button.click();
    button = page.locator('a.addon-continue-btn:visible');
    await expect(button).toHaveText('Continuar', { timeout: 30000 });
    await expect(button).toHaveAttribute('aria-disabled', 'false');
  }
  const models = await button.getAttribute('data-modelcode');
  const extra = trade.allowedBundle(models);
  gate.arm();
  const [ack] = await Promise.all([
    page.waitForResponse(gate.matches, { timeout: 45000 }),
    button.click(),
  ]);
  if (!ack.ok() || await ack.finished()) throw Error('CL_TRADE_UNCONFIRMED_ADD_NO_RETRY');
  gate.verify();
  return { extra, status: ack.status() };
}

export async function verifyClPdpTrade(info) {
  const config = cl.getClQstConfig();
  trade.scope(info, config);
  await assertDstCommerceAvailable(config);
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9223', { timeout: 45000 });
  const wmc = browser.contexts()[0];
  const home = await lanes.findMarketLane(wmc, 'cl');
  if (home?.url() !== 'https://p6-pre-qa2.samsung.com/cl/') throw Error('BLOCKED: CL_TRADE_NAMED_HOME_REQUIRED');
  // Isolate the guest cart from the operator's S2 session.
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.addCookies(trade.wmcCookies(await wmc.cookies(trade.pdp)));
    const page = await context.newPage();
    const gate = trade.guard(config);
    await page.route('**/*', route => {
      const request = route.request();
      return gate.allow(request, request.isNavigationRequest() && request.frame() === page.mainFrame())
        ? route.fallback() : route.abort('blockedbyclient');
    });
    const code = await test.step('Prove a CL guest and an empty cart without removing existing items', async () => {
      await verifyDstGuestIdentity(page, config, 'CL');
      const cart = await readCart(page, config);
      const emptyCode = gate.begin(cart);
      const main = page.getByRole('main');
      await expect(main).toBeVisible({ timeout: 30000 });
      await expect(main.getByText(trade.sku, { exact: true })).toHaveCount(0);
      return emptyCode;
    });
    await test.step('Select Recicla y Ahorra on the CL buying tool and confirm the approved notebook', async () => {
      await page.goto(trade.pdp, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await expect(page).toHaveURL(trade.pdp);
      await expect(page.locator('a.add-to-cart-btn:visible')).toHaveAttribute('data-modelcode', trade.sku, { timeout: 45000 });
      const panel = page.locator('.product__tradein_option:visible');
      await expect(panel).toContainText(offer, { timeout: 45000 });
      const { dialog, step } = await chooseNotebook(page, panel);
      await confirmService(dialog, step, panel);
    });
    await test.step('Add the configured phone once and verify the persisted Trade-in in the CL cart', async () => {
      const { extra, status } = await addOnce(page, gate);
      const proof = trade.cartProof(await readCart(page, config), code, extra);
      const main = page.getByRole('main');
      await expect(main.getByText(trade.sku, { exact: true }).first()).toBeVisible({ timeout: 45000 });
      await expect(main.getByRole('button', { name: 'Eliminar Recicla y Ahorra', exact: true })).toBeVisible();
      gate.verify();
      await info.attach('CL Trade-in from PDP persisted on cart', {
        contentType: 'application/json', body: JSON.stringify({ ...proof, addStatus: status, fromPdp: true }),
      });
    });
  } finally {
    await context.close();
  }
}
