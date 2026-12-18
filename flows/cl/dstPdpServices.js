import { chromium, test, expect } from '@playwright/test';
import cl from '../../config/markets/cl';
import pilot from '../../utils/dstPilot.cjs';
import policy from '../../utils/clDstPdpServices.cjs';
import lanes from '../../utils/preqa2MarketLanes.cjs';
import care from './careFlows.cjs';
import { verifyDstGuestIdentity } from '../smb/dstGuestRewards';

async function openBuyingTool(page, fixture) {
  await page.goto(fixture.pdp, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await expect(page).toHaveURL(fixture.pdp);
  const add = page.locator('a.add-to-cart-btn:visible');
  await expect(add).toBeVisible({ timeout: 45000 });
  await page.waitForLoadState('load', { timeout: 45000 });
  if (await add.getAttribute('data-modelcode') !== fixture.sku) {
    throw Error('BLOCKED: CL_PDP_SERVICE_SELECTED_SKU_MISMATCH');
  }
  return add;
}

async function readCart(page, config) {
  const [cart] = await Promise.all([
    page.waitForResponse(r => {
      const u = new URL(r.url());
      return r.request().method() === 'GET' && policy.commerce.includes(u.origin) &&
        r.request().frame() === page.mainFrame() && page.url() === config.cartUrl.href &&
        u.pathname === policy.site + 'users/current/carts/current';
    }, { timeout: 60000 }).then(response => {
      expect(response.status()).toBe(200);
      return response.json();
    }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  await expect(page).toHaveURL(config.cartUrl.href);
  return cart;
}

async function checkCart(page, config, fixture, before) {
  // WMC can evict a GET response during navigation. Repeat only the read of
  // the same cart, never the PDP or Add action.
  const cart = await readCart(page, config).catch(error => {
    if (!/Network\.getResponseBody[^\n]*No resource with given identifier found/.test(error.message) ||
        page.url() !== config.cartUrl.href) throw error;
    return readCart(page, config);
  });
  const proof = policy.cartSnapshot(cart, fixture, before);
  if (before) {
    await expect(page.getByRole('heading', { name: /carrito.*vac[ií]o|no hay productos/i })).toBeVisible({ timeout: 45000 });
  } else {
    const main = page.getByRole('main');
    await expect(main.getByText(fixture.sku, { exact: true }).first()).toBeVisible({ timeout: 45000 });
    await expect(care.clCareRemoveControl(page, config)).toBeVisible({ timeout: 45000 });
    await expect(main.getByText(/Robo/i).first()).toBeVisible({ timeout: 45000 });
  }
  return proof;
}

async function selectCare(page, fixture) {
  const noTrade = page.locator('.s-option-trade .js-no-tradein:visible');
  if (await noTrade.isVisible()) await noTrade.press('Enter');
  const carePanel = page.locator('.s-option-care:visible');
  await expect(carePanel).toContainText('Samsung Care+', { timeout: 40000 });
  const choice = carePanel.locator('.js-smc').filter({ hasText: /\bRobo\b/ });
  await expect(choice).toHaveCount(1);
  await expect(choice.locator('[an-la="samsung care:Robo"]')).toHaveAttribute('data-modelcode', fixture.sku);
  fixture.carePrice = policy.carePrice(await choice.innerText());
  // The buying tool restores the selected plan on a return visit. Opening an
  // already selected plan does not show the first-selection confirmation.
  if (!/\bis-checked\b/.test(await choice.getAttribute('class'))) {
    await choice.locator('input.js-care-layer').press('Enter');
    const modal = page.locator('#hubble-care-layer:visible');
    await expect(modal).toContainText(/\bRobo\b/, { timeout: 30000 });
    await modal.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(modal).toBeHidden();
  }
  await expect(choice).toHaveClass(/\bis-checked\b/);
}

export async function verifyClPdpService(info) {
  const config = cl.getClQstConfig();
  const fixture = policy.scope(info, config);
  const browser = await chromium.connectOverCDP(process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223', { timeout: 45000 });
  const home = policy.wmc + '/cl/';
  const navigation = [home, fixture.pdp, config.setupUrl.href, config.baseUrl.href, config.cartUrl.href];
  let page, attached = false, allowAdd = false;
  const guard = route => {
    const req = route.request(), url = new URL(req.url());
    if (req.isNavigationRequest() && req.frame() === page.mainFrame() && !navigation.includes(url.origin + url.pathname) ||
        pilot.isFinancialSubmission(req.method(), req.url()) || /account\.samsung\.com|storedomain\/setdata/i.test(req.url())) {
      return route.abort('blockedbyclient');
    }
    if (url.pathname.includes('/tokocommercewebservices/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) {
      if (!allowAdd || !policy.isAdd(req)) return route.abort('blockedbyclient');
      allowAdd = false;
    }
    return route.fallback();
  };
  try {
    page = await lanes.findMarketLane(browser.contexts()[0], 'cl');
    if (page?.url() !== home) throw Error('BLOCKED: CL_PREQA2_IDLE_NAMED_TAB_REQUIRED');
    await page.route('**/*', guard);
    attached = true;
    await page.bringToFront();
    await test.step('Check the exact configured variant before using the CL guest session', async () => {
      await openBuyingTool(page, fixture);
    });
    await test.step('Prove CL S2 guest identity and preserve any existing cart', async () => {
      await verifyDstGuestIdentity(page, config, 'CL');
      await checkCart(page, config, fixture, true);
    });
    let add;
    await test.step('Select the service on the CL buying tool before adding anything', async () => {
      add = await openBuyingTool(page, fixture);
      await selectCare(page, fixture);
      await expect(add).toHaveAttribute('data-modelcode', fixture.sku);
      await expect(add).toHaveAttribute('canaddtocart', 'true');
    });
    await test.step('Add once and prove the linked service after reloading the CL S2 cart', async () => {
      // The first Continuar on this CL variant opens a free-gift step.
      // Only the second CTA carries the phone, Care+ and the proposed gift.
      if ((await add.innerText()).trim() === 'Continuar') {
        await add.click();
        add = page.locator('a.addon-continue-btn:visible');
        await expect(add).toHaveText('Continuar', { timeout: 30000 });
        await expect(add).toHaveAttribute('aria-disabled', 'false');
        Object.assign(fixture, policy.buyingToolBundle(await add.getAttribute('data-modelcode'), fixture.sku));
      }
      allowAdd = true;
      const [ack] = await Promise.all([
        page.waitForResponse(r => policy.isAdd(r.request()), { timeout: 45000 }),
        add.click(),
      ]);
      expect(ack.ok()).toBe(true);
      // CL's add-on step can stay on the PDP even after a successful POST.
      // Navigate to the CL cart and verify the persisted server and UI state.
      if (!fixture.planSku) await expect(page).toHaveURL(config.cartUrl.href, { timeout: 60000 });
      const proof = await checkCart(page, config, fixture, false);
      await info.attach('CL PDP service persisted in cart', { contentType: 'application/json',
        body: JSON.stringify({ ...proof, officialSku: fixture.officialSku, fromPdp: true, addStatus:ack.status() }) });
    });
  } finally {
    try {
      if (attached && !page.isClosed()) {
        try { await page.goto(home, { waitUntil: 'domcontentloaded', timeout: 45000 }); }
        finally { await page.unroute('**/*', guard); }
      }
    } finally {
      await browser.close();
    }
  }
}
