import { chromium, expect, test } from '@playwright/test';
import pe from '../../config/markets/pe';
import pilot from '../../utils/dstPilot.cjs';
import lanes from '../../utils/preqa2MarketLanes.cjs';
import commerce from '../../utils/peDstPdpTrade.cjs';
import policy from '../../utils/peDstPdpTradeUp.cjs';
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

async function openTv(page) {
  const response = await page.goto(policy.pdp, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const body = page.locator('body');
  if (response?.status() === 400 && /request header or cookie too large/i.test(await body.innerText())) {
    throw Error('BLOCKED: PE_TRADE_UP_WMC_REQUEST_HEADER_TOO_LARGE');
  }
  if (response?.status() !== 200 || page.url() !== policy.pdp || /please login through WMC/i.test(await body.innerText())) {
    throw Error('BLOCKED: PE_TRADE_UP_WMC_BUYING_TOOL_REQUIRED');
  }
  const panel = page.locator('.pd-select-option.trade-in:visible');
  await expect(panel).toContainText(/Recicla tu equipo con Ecocanje/i, { timeout: 45000 });
  await expect(panel.locator('[an-la="trade-up:yes"]')).toHaveCount(1);
  const add = page.locator('[data-modelcode="' + policy.sku + '"]:visible')
    .filter({ hasText: /^Agregar al carrito$/i }).first();
  await expect(add).toBeVisible();
  return { panel, add };
}

async function selectEcocanjeWithEvidence(page, panel, info, requests) {
  const recordResponse = response => {
    const action = policy.operation(response.request().method(), response.url());
    if (action === 'questions' || action === 'assessment') requests[action] = response.status();
  };
  page.on('response', recordResponse);
  try {
    return await policy.selectEcocanje(page, panel);
  } catch (error) {
    // The borrowed tab returns home before Playwright collects its failure snapshot.
    // Capture only control state and HTTP status, never the form, URLs or serial.
    const controls = await panel.locator('input[an-la="trade-up:yes"]').evaluateAll(inputs =>
      inputs.map(input => ({
        checked: input.checked, disabled: input.disabled, focused: document.activeElement === input,
        labels: input.labels?.length ?? 0,
      }))).catch(() => null);
    const count = selector => page.locator(selector).count().catch(() => null);
    const state = {
      onPdp: page.url() === policy.pdp, controls, requests,
      popupShells: await count('.trade-in-popup'),
      visiblePopups: await count('.trade-in-popup:visible'),
      visibleDialogs: await count('[role="dialog"]:visible'),
      visibleAlerts: await count('.vd-trade-in-alert-popup:visible'),
    };
    await info.attach('PE Ecocanje before returning home', {
      contentType: 'application/json', body: JSON.stringify(state),
    }).catch(() => {});
    throw error;
  } finally {
    page.off('response', recordResponse);
  }
}

export async function verifyPePdpTradeUp(info) {
  const config = pe.getPeQstConfig();
  policy.assertScope(info, config);
  const browser = await chromium.connectOverCDP(process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223', { timeout: 90000 });
  const context = browser.contexts()[0];
  const page = await lanes.findMarketLane(context, 'pe');
  if (page?.url() !== policy.home) throw Error('BLOCKED: PE_PREQA2_IDLE_NAMED_TAB_REQUIRED');
  let guard, evaluating = false, allowAdd = false;
  const requests = { questions: null, assessment: null, blockedCommerceWrites: 0 };
  try {
    const navigation = [policy.home, policy.pdp, config.setupUrl.href, config.baseUrl.href, config.cartUrl.href];
    guard = route => {
      const request = route.request(), url = new URL(request.url());
      if ((request.isNavigationRequest() && request.frame() === page.mainFrame() &&
          !navigation.includes(url.origin + url.pathname)) || pilot.isFinancialSubmission(request.method(), request.url()) ||
          /account\.samsung\.com|storedomain\/setdata/i.test(request.url())) return route.abort('blockedbyclient');
      if (url.pathname.includes('/tokocommercewebservices/') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
        const operation = policy.operation(request.method(), request.url());
        if (operation === 'add' && allowAdd) allowAdd = false;
        else if (!evaluating || !['questions', 'assessment'].includes(operation)) {
          if (evaluating) requests.blockedCommerceWrites++;
          return route.abort('blockedbyclient');
        }
      }
      return route.fallback();
    };
    await page.route('**/*', guard);
    await test.step('Verify the PE DU8200 buying tool offers Ecocanje before using the guest cart', () => openTv(page));
    const code = await test.step('Prove PE S2 guest identity and preserve any existing cart', async () => {
      await verifyDstGuestIdentity(page, config, 'PE');
      const initial = policy.emptyCart(await readCart(page, config));
      await expect(page.getByRole('heading', { name: /carrito.*vac[ií]o|no hay productos/i })).toBeVisible();
      return initial;
    });
    const discount = await test.step('Apply Ecocanje on the TV PDP, then add once', async () => {
      const { panel, add } = await openTv(page);
      evaluating = true;
      const quoted = await selectEcocanjeWithEvidence(page, panel, info, requests);
      evaluating = false;
      await expect(add).toHaveAttribute('data-modelcode', policy.sku);
      allowAdd = true;
      const [result] = await Promise.all([
        page.waitForResponse(r => policy.operation(r.request().method(), r.url()) === 'add', { timeout: 45000 }),
        add.click({ timeout: 30000 }),
      ]);
      if (allowAdd || !result.ok() || await result.finished()) throw Error('PE_PDP_TRADE_UP_ADD_UNPROVEN');
      return quoted;
    });
    await test.step('Verify the linked Trade-up and quoted PEN discount after reloading the cart', async () => {
      const proof = policy.verifyCart(await readCart(page, config), code, discount);
      const main = page.getByRole('main');
      await expect(main.getByText(policy.sku, { exact: true })).toBeVisible({ timeout: 30000 });
      await expect(main.getByText(/Samsung OLED TVs/i).first()).toBeVisible();
      await expect(main.getByRole('button', { name: /(Remove|Eliminar).*(Ecocanje|Trade[- ]?Up)/i })).toBeEnabled();
      await info.attach('PE Ecocanje selected on PDP and linked in cart', {
        contentType: 'application/json', body: JSON.stringify({ ...proof, fromPdp: true, submitted: false }),
      });
    });
  } finally {
    evaluating = false;
    allowAdd = false;
    if (guard && !page.isClosed()) {
      try { await page.goto(policy.home, { waitUntil: 'domcontentloaded', timeout: 45000 }); }
      finally { await page.unroute('**/*', guard); }
    }
  }
}
