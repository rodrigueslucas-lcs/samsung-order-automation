import { chromium, expect, test } from '@playwright/test';
import pe from '../../config/markets/pe';
import pilot from '../../utils/dstPilot.cjs';
import lanes from '../../utils/preqa2MarketLanes.cjs';
import care from '../../utils/peDstPdpCare.cjs';
import commerce from '../../utils/peDstPdpTrade.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

async function readCart(page, config) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return r.request().method() === 'GET' && r.request().frame() === page.mainFrame() &&
        page.url() === config.cartUrl.href && [commerce.api, commerce.smbApi].includes(url.origin) &&
        url.pathname === commerce.site + 'users/current/carts/current';
    }, { timeout: 60000 }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  await expect(page).toHaveURL(config.cartUrl.href);
  expect(response.status()).toBe(200);
  return response.json();
}

async function buyingTool(page, info) {
  let loginRedirect = false;
  const observe = res => {
    if (res.url() !== care.pdp || !res.request().isNavigationRequest() ||
        res.request().frame() !== page.mainFrame() || res.status() !== 302) return;
    loginRedirect = care.isWmcRedirect(res.headers().location);
  };
  page.on('response', observe);
  let response;
  try {
    response = await page.goto(care.pdp, { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch (error) {
    if (!loginRedirect) throw error;
  } finally {
    page.off('response', observe);
    await info.attach('PE buying tool navigation', {
      contentType: 'application/json',
      body: JSON.stringify({ status: response?.status() ?? null, loginRedirect, reachedPdp: page.url() === care.pdp }),
    });
  }
  if (loginRedirect) throw Error('BLOCKED: PE_PDP_CARE_WMC_LOGIN_REQUIRED');
  if (response?.status() !== 200 || page.url() !== care.pdp ||
      await page.getByText(/please login through WMC/i).isVisible()) {
    throw Error('BLOCKED: PE_PDP_CARE_BUYING_TOOL_REQUIRED');
  }
  const add = page.locator('a.add-to-cart-btn:visible');
  await expect(add).toBeVisible({ timeout: 45000 });
  await page.waitForLoadState('load', { timeout: 45000 });
  if (await add.getAttribute('data-modelcode') !== care.sku) {
    throw Error('BLOCKED: PE_PDP_CARE_ZEPHYR_VARIANT_REQUIRED');
  }
  return add;
}

async function selectCare(page, add) {
  const skipTrade = page.locator('.s-option-trade .js-no-tradein:visible');
  if (await skipTrade.isVisible()) await skipTrade.press('Enter');
  const panel = page.locator('.s-option-care:visible');
  await expect(panel).toContainText('Samsung Care+', { timeout: 40000 });
  const choice = panel.locator('.js-smc:visible').filter({
    has: page.locator('[an-la^="samsung care:"][data-modelcode="' + care.sku + '"]'),
  }).filter({ hasText: /S\/\s*\d/ }).first();
  await expect(choice).toBeVisible();
  const quote = care.identifyPlan(await choice.innerHTML(), await choice.innerText());
  if (!/\bis-checked\b/.test(await choice.getAttribute('class'))) {
    await choice.locator('input.js-care-layer').press('Enter');
    const modal = page.locator('#hubble-care-layer:visible');
    await expect(modal).toContainText(/Samsung Care\+/i, { timeout: 30000 });
    await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(modal).toBeHidden();
  }
  await expect(choice).toHaveClass(/\bis-checked\b/);
  expect(care.identifyPlan(await choice.innerHTML(), await choice.innerText())).toEqual(quote);
  await expect(add).toHaveAttribute('data-modelcode', care.sku);
  await expect(add).toHaveAttribute('canaddtocart', 'true');
  return quote;
}

export async function verifyPePdpCare(info) {
  const config = pe.getPeQstConfig();
  care.assertScope(info, config);
  const browser = await chromium.connectOverCDP(process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223', { timeout: 40000 });
  const navigation = [care.home, care.pdp, config.setupUrl.href, config.baseUrl.href, config.cartUrl.href];
  let page, armed = false, attached = false;
  const guard = route => {
    const request = route.request(), url = new URL(request.url());
    if ((request.isNavigationRequest() && request.frame() === page.mainFrame() &&
        !navigation.includes(url.origin + url.pathname)) || pilot.isFinancialSubmission(request.method(), request.url()) ||
        /account\.samsung\.com|storedomain\/setdata/i.test(request.url())) return route.abort('blockedbyclient');
    if (url.pathname.includes('/tokocommercewebservices/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
      if (!armed || !care.isAdd(request)) return route.abort('blockedbyclient');
      armed = false;
    }
    return route.fallback();
  };
  try {
    page = await lanes.findMarketLane(browser.contexts()[0], 'pe');
    if (page?.url() !== care.home) throw Error('BLOCKED: PE_PREQA2_IDLE_NAMED_TAB_REQUIRED');
    await page.route('**/*', guard);
    attached = true;
    await test.step('Check the exact Zephyr variant before using the PE guest cart', () => buyingTool(page, info));
    const code = await test.step('Verify anonymous PE S2 identity and preserve existing cart contents', async () => {
      await verifyDstGuestIdentity(page, config, 'PE');
      const cart = await readCart(page, config);
      const empty = care.emptyCart(cart);
      await expect(page.getByRole('heading', { name: /carrito.*vac[ií]o|no hay productos/i })).toBeVisible();
      return empty;
    });
    const quote = await test.step('Select Care+ in the buying tool and add the phone and plan once', async () => {
      let add = await buyingTool(page, info);
      const selected = await selectCare(page, add);
      if ((await add.innerText()).trim() === 'Continuar') {
        await add.click();
        add = page.locator('a.addon-continue-btn:visible');
        await expect(add).toHaveAttribute('aria-disabled', 'false');
        await expect(add).toHaveAttribute('data-modelcode', care.sku + ',' + selected.planSku);
      }
      armed = true;
      const [ack] = await Promise.all([
        page.waitForResponse(r => care.isAdd(r.request()), { timeout: 45000 }),
        add.click(),
      ]);
      if (armed || !ack.ok() || await ack.finished()) throw Error('PE_PDP_CARE_ADD_UNPROVEN');
      return selected;
    });
    await test.step('Verify the same phone, linked plan and PEN quote on the reloaded PE cart', async () => {
      const proof = care.persisted(await readCart(page, config), code, quote);
      const main = page.getByRole('main');
      await expect(main.getByText(care.sku, { exact: true })).toBeVisible({ timeout: 30000 });
      await expect(main.getByText(/^SC\+:|Samsung Care\+/i).first()).toBeVisible();
      await expect(main.getByRole('button', { name: 'Remove Servicios Adicionales', exact: true })).toBeEnabled();
      await info.attach('PE Care+ selected on PDP and linked in cart', {
        contentType: 'application/json', body: JSON.stringify({ ...proof, fromPdp: true, submitted: false }),
      });
    });
  } finally {
    armed = false;
    try {
      if (attached && !page.isClosed()) {
        try { await page.goto(care.home, { waitUntil: 'domcontentloaded', timeout: 45000 }); }
        finally { await page.unroute('**/*', guard); }
      }
    } finally { await browser.close(); }
  }
}
