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
  if (await add.getAttribute('data-modelcode') !== fixture.sku) {
    throw Error('BLOCKED: CL_PDP_SERVICE_SELECTED_SKU_MISMATCH');
  }
  return add;
}

async function checkCart(page, config, fixture, before) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const u = new URL(r.url());
      return r.request().method() === 'GET' && policy.commerce.includes(u.origin) &&
        u.pathname === policy.site + 'users/current/carts/current';
    }, { timeout: 60000 }),
    page.goto(config.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  await expect(page).toHaveURL(config.cartUrl.href);
  expect(response.status()).toBe(200);
  const proof = policy.cartSnapshot(await response.json(), fixture, before);
  if (before) {
    await expect(page.getByRole('heading', { name: /carrito.*vac[ií]o|no hay productos/i })).toBeVisible({ timeout: 45000 });
  } else {
    const main = page.getByRole('main');
    await expect(main.getByText(fixture.sku, { exact: true }).first()).toBeVisible({ timeout: 45000 });
    await expect(care.clCareRemoveControl(page, config)).toBeVisible();
    await expect(main.getByText(/Robo/i).first()).toBeVisible();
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
  await choice.locator('input.js-care-layer').press('Enter');
  const modal = page.locator('#hubble-care-layer:visible');
  await expect(modal).toContainText(/\bRobo\b/, { timeout: 30000 });
  await modal.getByRole('button', { name: 'Confirmar', exact: true }).press('Enter');
  await expect(modal).toBeHidden();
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
    });
    await test.step('Add once and prove the linked service after reloading the CL S2 cart', async () => {
      allowAdd = true;
      const [ack] = await Promise.all([
        page.waitForResponse(r => policy.isAdd(r.request()), { timeout: 45000 }),
        add.press('Enter'),
      ]);
      expect(ack.ok()).toBe(true);
      await expect(page).toHaveURL(config.cartUrl.href, { timeout: 60000 });
      const proof = await checkCart(page, config, fixture, false);
      await info.attach('CL PDP service persisted in cart', { contentType: 'application/json',
        body: JSON.stringify({ ...proof, officialSku: fixture.officialSku, fromPdp: true }) });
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
