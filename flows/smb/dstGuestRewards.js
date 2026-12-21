import desktopViewport from '../../utils/desktopViewport.cjs';
import { expect } from '@playwright/test';
import mxConfig from '../../utils/mxConfig';
import peConfig from '../../config/markets/pe';
import clConfig from '../../config/markets/cl';
import coConfig from '../../config/markets/co';
import coReminder from '../co/notificationReminder.cjs';
import { reachMxGuestPayment } from '../../tests/markets/mx/dst/base-store/mxFlows';
import { reachPeGuestPayment } from '../pe/storefrontCheckout';
import { assertDstCommerceAvailable, dstContextOptions } from './dstQuickWins';
import assertions from './dstCartAssertions';
import pilot from '../../utils/dstPilot.cjs';
import screenshotSafety from './dstPilotSafety';
import evidence from '../../reporting/evidence/evidenceContext';

const targets = {
  MX: { id: 'SAM-24975', config: mxConfig.getMxConfig },
  PE: { id: 'SAM-25066', config: peConfig.getPeQstConfig },
};

export async function verifyDstGuestIdentity(page, config, market) {
  const origin = new URL(config.baseUrl).origin;
  const api = new Set([`https://${config.environment.toLowerCase()}-api-cdn.ecom-stg.samsung.com`, `https://${config.environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`]);
  const setup = config.bootstrapUrl || config.setupUrl;
  await page.goto(setup.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await expect(page.getByText(/You can access pages now/i)).toBeVisible({ timeout: 30000 });
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return r.request().method() === 'GET' && api.has(url.origin) && url.pathname === `/tokocommercewebservices/v2/${market.toLowerCase()}/users/current`;
    }, { timeout: 30000 }),
    page.goto(config.baseUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  if (response.status() !== 200 || (await response.json()).uid !== 'anonymous') throw new Error('DST_GUEST_IDENTITY_NOT_PROVEN');
  await expect(page).toHaveURL(url => url.origin === origin && url.pathname.startsWith(`/${market.toLowerCase()}/`));
}

export async function runGuestRewardsJourney(page, config, market, info) {
  const stages = [];
  const observeStage = async stage => {
    if (stage !== ['cart', 'checkout', 'payment'][stages.length]) throw new Error('DST_GUEST_REWARDS_STAGE_ORDER_INVALID');
    const proof = await assertions.validateRewardsText(page, stage);
    stages.push(stage);
    evidence.recordBusinessEvidence(info, { suite: 'DST', market, store: 'BASE_STORE', zephyrId: targets[market].id, identity: 'guest', ...proof });
  };
  if (market === 'MX') await reachMxGuestPayment(page, config, 'mx.dst.rewards@example.com', { observeStage });
  else if (market === 'PE') await reachPeGuestPayment(page, config, { observeStage });
  else throw new Error('DST_GUEST_REWARDS_SCOPE_NOT_REVIEWED');
  await expect(page).toHaveURL(/CHECKOUT_STEP_PAYMENT/);
  expect(stages.join(',')).toBe('cart,checkout,payment');
}

export async function withDstGuestRewards(browser, info, market, id) {
  if (!targets[market] || targets[market].id !== id) throw new Error('DST_GUEST_REWARDS_SCOPE_NOT_REVIEWED');
  return withDstGuestScenario(browser, info, market, id, (page, config) => runGuestRewardsJourney(page, config, market, info));
}

export async function withDstGuestScenario(browser, info, market, id, run) {
  const selected = market === 'CL' ? { config: clConfig.getClQstConfig }
    : market === 'CO' ? { config: coConfig.getCoQstConfig } : targets[market];
  const saveId = { MX: 'SAM-24995', PE: 'SAM-25088' }[market];
  const cartIds = {
    MX: ['SAM-24976', 'SAM-24977', 'SAM-24970', 'SAM-24984', 'SAM-24973', 'SAM-24978', 'SAM-24979', 'SAM-24996'], PE: ['SAM-25067', 'SAM-25078', 'SAM-25060', 'SAM-25070', 'SAM-25069'],
    CL: ['SAM-24789', 'SAM-24795', 'SAM-24792', 'SAM-24799', 'SAM-24802', 'SAM-24796', 'SAM-24798'], CO: ['SAM-24887', 'SAM-24888', 'SAM-24895', 'SAM-24881', 'SAM-24884', 'SAM-24889', 'SAM-24890'],
  }[market] || [];
  const mobileId = { MX: 'SAM-25015', PE: 'SAM-25107', CL: 'SAM-24834', CO: 'SAM-24924' }[market];
  const stickyId = { CL: 'SAM-24835', PE: 'SAM-25108', MX: 'SAM-25016', CO: 'SAM-24925' }[market];
  if (!selected || !id || ![selected.id, saveId, mobileId, stickyId, ...cartIds].includes(id) || typeof run !== 'function') throw new Error('DST_GUEST_REWARDS_SCOPE_NOT_REVIEWED');
  // On S2 the Flip6 guest cart offers two normal delivery modes. The first
  // one returned HTTP 500 on both native updates. Use the confirmed second
  // mode for this journey only, respecting SKU and delivery overrides.
  const base = selected.config();
  const config = ['SAM-25066', 'SAM-25107', 'SAM-25108'].includes(id) && base.environment === 'S2' &&
    base.sku === peConfig.PROVEN_PE_QST_ST2_SKU && !process.env.PE_QST_PDP_URL && !base.guestDeliveryModeCode
    ? { ...base, guestDeliveryModeCode: 'pe-NORMAL2-0to1KG' } : base;
  if (!new URL(config.baseUrl).pathname.startsWith(`/${market.toLowerCase()}/`)) throw new Error('DST_GUEST_MARKET_MISMATCH');
  await assertDstCommerceAvailable(config);
  // No stored identity, refresh, session export or borrowed account/cart.
  const mobile = id === mobileId || id === stickyId;
  const device = mobile ? dstContextOptions({ mobile: true }) : desktopViewport.desktopOptions({ width: 1440, height: 1000 });
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...device });
  const prohibited = [];
  try {
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      const write = !['GET', 'HEAD', 'OPTIONS'].includes(request.method());
      if (pilot.isFinancialSubmission(request.method(), request.url()) ||
          write && /cronjobs?|backoffice|\/users\/[^/]+\/addresses(?:\/|$)/i.test(url.pathname) ||
          request.isNavigationRequest() && url.hostname === 'account.samsung.com') {
        prohibited.push('financial-profile-admin-or-login'); return route.abort('blockedbyclient');
      }
      return route.fallback();
    });
    const page = await context.newPage();
    if (market === 'CO') await coReminder.installCoNotificationReminder(page, { mobile });
    const screenshot = page.screenshot.bind(page);
    page.screenshot = options => screenshot(screenshotSafety.pilotScreenshotOptions(options, info));
    await verifyDstGuestIdentity(page, config, market);
    await run(page, config);
    expect(prohibited, 'Guest Rewards cannot submit orders/payments, persist profile data or log in').toEqual([]);
  } finally {
    await context.close();
  }
}
