import { expect, test } from '@playwright/test';
import { withDstRegistered } from '../smb/dstQuickWins';
import { observeCart, summary } from '../smb/dstQuickWinAssertions';
import { mxQstCart, openMxQstPdp } from '../../tests/markets/mx/qst/base-store/mxQstFlows';
import ProductPage from '../../pages/ProductPage';
import mx from '../../utils/mxConfig';
import cartReadback from '../../utils/mxCartReadback.cjs';
import policy from '../../utils/mxDstRegisteredSummary.cjs';
import server from '../../utils/eppServerProof.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

async function readCart(page, cfg, previousUid) {
  const response = suffix => page.waitForResponse(r => r.request().method() === 'GET' &&
    r.url().split('?')[0] === policy.current + suffix && r.request().frame() === page.mainFrame(),
  { timeout: 60000 });
  const [identity, cart] = await Promise.all([
    response(''), response('/carts/current'),
    page.goto(cfg.cartUrl.href, { waitUntil: 'domcontentloaded', timeout: 60000 }),
  ]);
  await expect(page).toHaveURL(cfg.cartUrl.href);
  if (identity.status() !== 200 || cart.status() !== 200) throw Error('BLOCKED: MX_SUMMARY_NATIVE_READ_REQUIRED');
  const user = await identity.json();
  if (!server.isRegisteredUser(user) || (previousUid && user.uid !== previousUid)) {
    throw Error('BLOCKED: MX_SUMMARY_REGISTERED_SESSION_REQUIRED');
  }
  return { uid: user.uid, cart: await cart.json() };
}

export async function validateMxRegisteredSummary(browser, info) {
  // Same discounted S2 product as the guest scenario. No implicit login,
  // promotional code, cart cleanup or fallback to another identity.
  const cfg = process.env.MX_QST_SKU || process.env.MX_SMOKE_SKU || process.env.MX_SMOKE_PDP_URL
    ? mx.getMxConfig() : mx.getMxConfig({ ...process.env, MX_QST_SKU: 'SM-S936BDBMLTM' });
  policy.assertRun(info, cfg);
  await withDstRegistered(browser, info, 'MX', policy.id, async ({ page }) => {
    const gate = policy.guard(cfg.sku);
    await page.route('**/*', route => gate.allow(route.request()) ? route.fallback() : route.abort('blockedbyclient'));
    const before = await readCart(page, cfg);
    const action = policy.cartAction(before.cart, cfg.sku);
    const main = page.getByRole('main');
    if (action === 'ADD') {
      await test.step('Add one discounted product only to an empty registered cart', async () => {
        await expect(main.getByText(/carrito.*vac[ií]o/i).first()).toBeVisible({ timeout: 30000 });
        await openMxQstPdp(page, cfg);
        const product = new ProductPage(page, { setupUrl: cfg.bootstrapUrl.href, sku: cfg.sku,
          pdpUrl: cfg.pdpUrl.href, cartUrl: cfg.cartUrl.href, cartReadback: cartReadback.readMxCartSku,
          reuseLoadedPdp: true });
        gate.arm(before.cart);
        const [response] = await Promise.all([
          page.waitForResponse(gate.matches, { timeout: 60000 }),
          product.addConfiguredPdpToCart({ waitForCartMutation: true }),
        ]);
        if (!response.ok() || await response.finished()) throw Error('MX_SUMMARY_ADD_NOT_CONFIRMED_NO_RETRY');
      });
    }
    gate.verify();
    const readback = observeCart(page, 'MX', 'S2', { includeEntries: true,
      acceptRequest: request => request.frame() === page.mainFrame() });
    try {
      const after = await readCart(page, cfg, before.uid);
      policy.cartAction(after.cart, cfg.sku, before.cart.code);
      const model = await readback.read();
      expect(model.entries).toMatchObject([{ product: { code: cfg.sku }, quantity: 1 }]);
      await expect(main.getByText(cfg.sku, { exact: true }).filter({ visible: true })).toHaveCount(1);
      await expect(main.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
      const result = await summary(page, mxQstCart(page, cfg), { read: async () => model },
        { rightSide: true, mxCart: true });
      gate.verify();
      evidence.recordBusinessEvidence(info, { zephyrId: policy.id, market: 'MX', environment: 'S2',
        suite: 'DST', store: 'BASE_STORE', sku: cfg.sku, identity: 'registered',
        reusedCart: action === 'READ', availableCoupons: true, ...result });
    } finally { readback.stop(); }
  });
}
