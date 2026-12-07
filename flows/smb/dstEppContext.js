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
  return eppConfig.getEppConfig(market, { ...env, [`${config.market}_EPP_PROGRAM`]: config.program,
    [`${config.market}_EPP_QST_PDP_URL`]: product.pdpUrl, [`${config.market}_EPP_QST_SKU`]: product.sku });
}

export async function withDstEpp(browser, info, market, id, run, { preservePromotionalCart = false } = {}) {
  const config = dstEppConfiguration(market);
  const lease = sessionStore.acquireEppLease(config);
  let context, guard, proof, readback;
  const forbidden = [];
  try {
    const session = sessionStore.loadEppSession(config);
    context = await browser.newContext({ storageState: session.storageState, viewport: { width: 1440, height: 1000 } });
    guard = await navigation.installEppNavigationGuard(context, config);
    await context.route('**/*', async route => {
      const request = route.request();
      if (pilot.isFinancialSubmission(request.method(), request.url()) ||
          (!['GET','HEAD','OPTIONS'].includes(request.method()) && /backoffice|cronjobs?/i.test(new URL(request.url()).pathname))) {
        forbidden.push('financial-or-administrative-write');
        return route.abort('blockedbyclient');
      }
      return route.fallback();
    });
    await sessionStore.installEppSessionStorage(context, config, session.sessionStorage);
    proof = serverProof.watchEppServerProof(context, config);
    const page = await context.newPage();
    await guard.protectPage(page);
    readback = observeCart(page, market, config.environment, { site: config.program, rootUrl: config.rootUrl });
    await openEppStore(page, config, { identityProof: proof });
    await proof.settle();
    if (!proof.accepted()) throw new Error('DST_EPP_IDENTITY_OR_ENTITLEMENT_NOT_PROVEN');
    evidence.recordBusinessEvidence(info, { suite: 'DST', market, store: 'EPP', environment: config.environment, zephyrId: id });
    await run({ page, config, readback, addCart: () => addConfiguredEppProduct(page, config, {
      currencyPattern: market === 'PE' ? /S\/\s*[\d,.]+/ : /\$\s*[\d,.]+/,
      ...(preservePromotionalCart ? { normalizeQuantity: false } : {}),
    }) });
    expect(forbidden, 'DST never submits orders/payments or administrative writes').toEqual([]);
  } finally {
    try { readback?.stop(); proof?.stop(); }
    finally {
      try { await guard?.dispose(); }
      finally { try { await context?.close(); } finally { lease.release(); } }
    }
  }
}
