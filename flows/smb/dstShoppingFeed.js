import { verifyDstGuestIdentity } from './dstGuestRewards';
import mx from '../../utils/mxConfig';
import { expect } from '@playwright/test';
import feed from '../../utils/dstShoppingFeed.cjs';
import evidence from '../../reporting/evidence/evidenceContext';

export async function runShoppingFeed(requestFactory, browser, info, market, id) {
  const ids = { MX: 'SAM-24961', PE: 'SAM-25054', CO: 'SAM-24872', CL: 'SAM-24783' };
  if (ids[market] !== id) throw new Error('DST_FEED_SCOPE_NOT_APPROVED');
  const environment = process.env.DST_ENVIRONMENT || 'S2';
  const url = feed.shoppingFeedUrl(market, environment);
  const mxGuest = market === 'MX' && environment === 'S2' &&
    url === 'https://stg2.shop.samsung.com/mx/googleShoppingFeed';
  let request;
  let context;
  try {
    // The storefront sends a fresh API context to SystemParking. Use the
    // same guest bootstrap as the UI without following redirects or login.
    if (mxGuest) {
      // A bare API session repeatedly returned 502. The verified guest
      // storefront returned the XML using this same context's request.
      context = await browser.newContext({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
      const guest = await context.newPage();
      const config = mx.getMxConfig({ MX_QST_ENVIRONMENT: 'S2' });
      await verifyDstGuestIdentity(guest, config, 'MX');
      await guest.close();
      request = context.request;
    } else {
      request = await requestFactory.newContext();
    }
    if (!mxGuest && environment === 'S2' && url.startsWith('https://stg2.shop.samsung.com/')) {
      const setup = await request.get('https://stg2.shop.samsung.com/getcookie.html', { maxRedirects: 0, timeout: 30000 });
      if (setup.status() !== 200 || !/You can access pages now/i.test(await setup.text()))
        throw new Error('DST_FEED_STAGING_BOOTSTRAP_FAILED');
    }
    // The public CO S2 feed reached the 30s deadline after successful setup.
    // Bound this same GET independently of setup and XML parsing. Never retry.
    const coFeed = market === 'CO' && environment === 'S2' &&
      url === 'https://stg2.shop.samsung.com/co/googleShoppingFeed';
    const response = await request.get(url, { maxRedirects: 0, timeout: market === 'MX' || coFeed ? 90000 : 30000 });
    if (response.status() >= 500) throw new Error(`DST_FEED_SERVER_HTTP_${response.status()}`);
    expect(response.status(), 'Approved feed must respond directly, without login redirects').toBe(200);
    const xml = await response.text();
    if (xml.length > 32 * 1024 * 1024) throw new Error('DST_FEED_SIZE_LIMIT_REQUIRES_REVIEW');
    context ??= await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    const proof = await page.evaluate(feed.shoppingFeedProof, { xml, reportErrors: true });
    await info.attach('shopping-feed-counts', {
      contentType: 'application/json',
      body: JSON.stringify({ market, environment, id, status: response.status(), ...proof }),
    });
    if (proof.errors) throw new Error(JSON.stringify(proof));
    evidence.recordBusinessEvidence(info, { suite: 'DST', market, store: 'BASE_STORE', environment, zephyrId: id, ...proof });
  } finally {
    try { await context?.close(); } finally { if (!mxGuest) await request?.dispose(); }
  }
}
