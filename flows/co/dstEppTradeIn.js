import { expect, test } from '@playwright/test';
import ProductPage from '../../pages/ProductPage';
import { dstEppConfiguration } from '../smb/dstEppContext';
import { bootstrapEppAccess } from '../eppStorefront';
import { cartQuote, verifyCoTradePresentation } from './dstTradeIn';
import trade from '../../utils/coDstEppTradeIn.cjs';
import session from '../../utils/eppSession.cjs';
import server from '../../utils/eppServerProof.cjs';
import navigation from '../../utils/eppNavigationGuard.cjs';
import overlays from '../../utils/eppStorefrontOverlays.cjs';
import desktop from '../../utils/desktopViewport.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

async function mutate(page, pending, action) {
  const [result] = await Promise.all([
    page.waitForResponse(r => r.request() === pending.request, { timeout: 60000 }),
    action(),
  ]);
  if (!result.ok() || await result.finished()) throw Error('CO_EPP_TRADE_WRITE_UNPROVEN_NO_RETRY');
}

export async function verifyCoEppTradeIn(browser, info) {
  const cfg = dstEppConfiguration('CO');
  trade.scope(cfg, info);
  const gate = trade.guard(cfg);
  const lease = session.acquireEppLease(cfg);
  let context, guard, proof;
  try {
    const expected = session.getPrimaryEppCredentials(cfg).email;
    const state = session.loadEppSession(cfg);
    if (!expected?.trim() || !state.storageState.cookies.length) throw Error('BLOCKED: CO_EPP_TRADE_FIRST_REQUIRED');
    context = await browser.newContext({
      ...desktop.desktopOptions({ width: 1440, height: 1000 }), storageState: state.storageState,
      serviceWorkers: 'block',
    });
    guard = await navigation.installEppNavigationGuard(context, cfg);
    await session.installEppSessionStorage(context, cfg, state.sessionStorage);
    const page = await context.newPage();
    await guard.protectPage(page);
    proof = server.watchEppServerProof(page, cfg, { expectedEmail: expected });
    let uid;
    const verifyAccess = async () => {
      await proof.settle();
      gate.verify();
      if (guard.lastBlocked() || !proof.accepted()) throw Error('BLOCKED: CO_EPP_TRADE_FIRST_ENTITLEMENT_REQUIRED');
    };
    await context.route('**/*', async route => {
      const request = route.request();
      const main = request.isNavigationRequest() && request.frame() === page.mainFrame();
      if (!gate.allow(request, main)) return route.abort('blockedbyclient');
      if (request.method() === 'POST') {
        await proof.settle();
        if (!uid || request.frame() !== page.mainFrame() || guard.lastBlocked() || !proof.accepted()) {
          return route.abort('blockedbyclient');
        }
      }
      return route.fallback();
    });
    const read = async () => {
      const response = suffix => page.waitForResponse(r => {
        const url = new URL(r.url());
        return r.request().method() === 'GET' && r.request().frame() === page.mainFrame() &&
          url.origin + url.pathname === trade.current + suffix;
      }, { timeout: 60000 });
      const [user, cart] = await Promise.all([
        response(''), response('/carts/current'),
        page.goto(cfg.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
      ]);
      await expect(page).toHaveURL(cfg.cartUrl.href);
      if (cart.status() !== 200 || user.status() !== 200) throw Error('CO_EPP_TRADE_NATIVE_READ_REQUIRED');
      uid = trade.requirePrimary(await user.json(), expected, uid);
      await verifyAccess();
      return cart.json();
    };
    await overlays.installEppOverlayDismissal(page, cfg);
    await bootstrapEppAccess(page, cfg);
    const empty = await test.step('Prove the entitled CO FIRST account and empty programme cart', async () => {
      const cart = await read();
      trade.requireEmpty(cart);
      await expect(page.getByRole('main').getByText(/carrito.*vac[ií]o|no hay productos/i).first())
        .toBeVisible({ timeout: 30000 });
      return cart;
    });
    await test.step('Add the configured EPP phone once and require its own Trade-in offer', async () => {
      await page.goto(cfg.pdpUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await expect(page).toHaveURL(cfg.pdpUrl.href);
      await verifyAccess();
      const product = new ProductPage(page, { setupUrl: null, pdpUrl: cfg.pdpUrl.href,
        sku: cfg.sku, cartUrl: cfg.cartUrl.href, reuseLoadedPdp: true });
      await mutate(page, gate.armProduct(empty), () => product.addConfiguredPdpToCart({ waitForCartMutation: true }));
      gate.assess(await read());
    });
    await test.step('Apply the CO quote to the same programme cart entry', async () => {
      const main = page.getByRole('main');
      await expect(main.getByText(cfg.sku, { exact: true })).toBeVisible({ timeout: 30000 });
      const add = main.locator('button[data-an-la="add service:trade-in"]');
      await expect(add).toBeEnabled();
      await verifyAccess();
      await add.click();
      const { price, finish } = await cartQuote(page);
      await verifyAccess();
      await mutate(page, gate.armService(), () => finish.click());
      const result = gate.proof(await read());
      await verifyCoTradePresentation(page, cfg.sku, price, { requireDelete: true });
      await verifyAccess();
      evidence.recordBusinessEvidence(info, { zephyrId: trade.id, suite: 'DST', store: 'EPP',
        market: 'CO', environment: 'S2', programme: cfg.program, ...result, quoteMatched: true, deleteIconVisible: true });
    });
  } finally {
    proof?.stop();
    try { await guard?.dispose(); } finally { try { await context?.close(); } finally { lease.release(); } }
  }
}
