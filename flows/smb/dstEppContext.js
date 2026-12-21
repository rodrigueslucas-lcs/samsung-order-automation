import desktopViewport from '../../utils/desktopViewport.cjs';
import { expect } from '@playwright/test';
import eppConfig from '../../config/markets/epp';
import sessionStore from '../../utils/eppSession.cjs';
import serverProof from '../../utils/eppServerProof.cjs';
import navigation from '../../utils/eppNavigationGuard.cjs';
import pilot from '../../utils/dstPilot.cjs';
import evidence from '../../reporting/evidence/evidenceContext';
import runtime from '../../utils/eppRuntimeData.cjs';
import { openEppStore, addConfiguredEppProduct } from '../eppStorefront';
import { observeCart } from './dstQuickWinAssertions';
import mxCart from '../../utils/dstMxEppCart.cjs';
import CartPage from '../../pages/CartPage';

// DST uses the same programme identity, entitlement and navigation guards as
// QST. Loading these modules during discovery never loads a session/browser.
export function dstEppConfiguration(market, env = process.env, readData = runtime.getEppRuntimeData) {
  const config = eppConfig.getEppConfig(market, env);
  const product = readData(config)?.product;
  if (!product || env[`${config.market}_EPP_QST_PDP_URL`] || env[`${config.market}_EPP_QST_SKU`]) return config;
  if (typeof product.pdpUrl !== 'string' || typeof product.sku !== 'string' || !product.sku.trim()) {
    throw new Error('DST_EPP_PRODUCT_FIXTURE_INCOMPLETE: approved product fields required; contents suppressed.');
  }
  // Same approved product source as the QST runner; never import Base Store
  // sessions, infer a SKU or override an explicitly selected product.
  const resolved = eppConfig.getEppConfig(market, { ...env, [`${config.market}_EPP_PROGRAM`]: config.program,
    [`${config.market}_EPP_QST_PDP_URL`]: product.pdpUrl, [`${config.market}_EPP_QST_SKU`]: product.sku });
  // The legacy entry PDP may belong to a different SKU. Verify the programme
  // at its home first. addConfiguredEppProduct opens the approved PDP itself.
  if (resolved.market === 'MX' && resolved.environment === 'S2' && resolved.program === 'pymesmx' &&
      !env.MX_EPP_STOREFRONT_URL && resolved.entryUrl.href !== resolved.pdpUrl.href &&
      resolved.entryUrl.pathname.startsWith(resolved.rootUrl.pathname + 'p/')) {
    return { ...resolved, entryUrl: resolved.rootUrl };
  }
  return resolved;
}

export async function withDstEpp(browser, info, market, id, run, { preservePromotionalCart = false } = {}) {
  const config = dstEppConfiguration(market);
  // The page guard marks only the exact DELETE it accepted for the new
  // profile address. A URL match alone cannot exempt any other request.
  const acceptedDeletes = market === 'MX' && id === 'SAM-25018' ? new WeakSet() : undefined;
  const readSummary = market === 'MX' && id === 'SAM-25024';
  const readOnly = market === 'MX' && process.env.DST_MX_EPP_READ_ONLY === '1';
  let protectCart = readSummary || readOnly;
  const lease = sessionStore.acquireEppLease(config);
  let context, guard, proof, readback, scope;
  const forbidden = [];
  try {
    const session = sessionStore.loadEppSession(config);
    context = await browser.newContext({ storageState: session.storageState, ...desktopViewport.desktopOptions({ width: 1440, height: 1000 }),
      ...(market === 'MX' ? {serviceWorkers:'block'} : {}) });
    guard = await navigation.installEppNavigationGuard(context, config);
    await context.route('**/*', async route => {
      const request = route.request();
      if (protectCart && !['GET','HEAD','OPTIONS'].includes(request.method()) &&
          /\/(?:carts|orders|addresses|payments)(?:\/|$)/i.test(new URL(request.url()).pathname)) {
        forbidden.push('write-during-cart-summary');
        return route.abort('blockedbyclient');
      }
      if (market === 'MX' && request.method() === 'DELETE' &&
          !acceptedDeletes?.delete(request) && !scope?.allowDelete(request)) {
        forbidden.push('unowned-cart-delete');
        return route.abort('blockedbyclient');
      }
      if (pilot.isFinancialSubmission(request.method(), request.url()) ||
          (!['GET','HEAD','OPTIONS'].includes(request.method()) && /backoffice|cronjobs?/i.test(new URL(request.url()).pathname))) {
        forbidden.push('financial-or-administrative-write');
        return route.abort('blockedbyclient');
      }
      return route.fallback();
    });
    await sessionStore.installEppSessionStorage(context, config, session.sessionStorage);
    proof = serverProof.watchEppServerProof(context, config,
      market === 'MX' ? { expectedEmail:sessionStore.getPrimaryEppCredentials(config).email } : {});
    const page = await context.newPage();
    await guard.protectPage(page);
    readback = observeCart(page, market, config.environment, { site: config.program, rootUrl: config.rootUrl });
    await openEppStore(page, config, { identityProof: proof });
    await proof.settle();
    if (!proof.accepted()) throw new Error('DST_EPP_IDENTITY_OR_ENTITLEMENT_NOT_PROVEN');
    evidence.recordBusinessEvidence(info, { suite: 'DST', market, store: 'EPP', environment: config.environment, zephyrId: id });
    if (market === 'MX') scope = mxCart.mxCartScope(page, config);
    const add = () => addConfiguredEppProduct(page, config, {
      currencyPattern: market === 'PE' ? /S\/\s*[\d,.]+/ : /\$\s*[\d,.]+/,
      resetMxCart: false,
      ...(preservePromotionalCart ? { normalizeQuantity: false } : {}),
    });
    const addCart = async () => {
      if (readOnly && !readSummary) throw Error('BLOCKED: DST_MX_EPP_READ_ONLY_REQUIRES_SUMMARY');
      if (!readSummary) return scope ? scope.add(add) : add();
      const product = await scope.existingSummary({ allowEmpty: !readOnly });
      if (!product) {
        protectCart = false;
        return scope.add(add);
      }
      await expect(page.getByRole('main').getByText(product.sku, { exact: true })).toBeVisible({ timeout: 30000 });
      await expect(page.getByRole('textbox', { name: 'Quantity', exact: true })).toHaveValue('1');
      await info.attach('MX EPP existing cart', { body: JSON.stringify(product), contentType: 'application/json' });
      return new CartPage(page, { cartUrl: config.cartUrl.href, storefront: config, sku: product.sku });
    };
    let scenarioFailure;
    try {
      await run({ page, config, readback, addCart, scope, acceptedDeletes });
    } catch (error) {
      scenarioFailure = error;
      throw error;
    } finally {
      if (readSummary) {
        const totals = page.locator('cx-cart-totals-v2:visible').first();
        if (await totals.isVisible().catch(() => false)) {
          const body = await totals.screenshot({ animations: 'disabled', timeout: 8000,
            mask: [totals.locator('input, textarea')] }).catch(() => null);
          if (body) await info.attach('MX EPP cart summary', { body, contentType: 'image/png' });
        }
      }
      try {
        await scope?.restore();
      } catch (cleanupError) {
        if (!scenarioFailure) throw cleanupError;
        throw new AggregateError([scenarioFailure, cleanupError],
          'DST_MX_EPP_CART_RECONCILIATION_REQUIRED: scenario and cleanup both failed');
      }
    }
    expect(forbidden, 'DST never submits orders/payments or administrative writes').toEqual([]);
  } finally {
    try { readback?.stop(); proof?.stop(); }
    finally {
      try { await guard?.dispose(); }
      finally { try { await context?.close(); } finally { lease.release(); } }
    }
  }
}
