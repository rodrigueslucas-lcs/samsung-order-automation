import { expect } from '@playwright/test';
import eppConfig from '../../config/markets/epp';
import sessionStore from '../../utils/eppSession.cjs';
import serverProof from '../../utils/eppServerProof.cjs';
import navigation from '../../utils/eppNavigationGuard.cjs';
import pilot from '../../utils/dstPilot.cjs';
import evidence from '../../reporting/evidence/evidenceContext';
import { openEppStore, addConfiguredEppProduct } from '../eppStorefront';
import { observeCart } from './dstQuickWinAssertions';

// DST uses the same programme identity, entitlement and navigation guards as
// QST. Loading these modules during discovery never loads a session/browser.
export async function withDstEpp(browser, info, market, id, run) {
  const config = eppConfig.getEppConfig(market);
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
