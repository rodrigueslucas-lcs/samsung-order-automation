const { chromium } = require('playwright');
const { normalizeMarketList, laneName, pageLaneName, isMarketRoute, probeMarketLane } = require('../utils/preqa2MarketLanes.cjs');
const { safePageIdentity } = require('../utils/wmcSessionState');

const endpoint = process.env.PREQA2_CDP_URL || 'http://127.0.0.1:9223';
const markets = normalizeMarketList(process.env.PREQA2_MARKETS || 'mx,pe,co,cl');

async function main() {
  // Attaching enumerates every open target. Match the bootstrap budget.
  const browser = await chromium.connectOverCDP(endpoint, { timeout: 20000 });
  try {
    const context = browser.contexts()[0];
    if (!context) throw new Error(`No browser context is available at ${endpoint}.`);

    const pages = context.pages().filter((page) => !page.isClosed());
    const results = [];

    for (const market of markets) {
      const expectedLane = laneName(market);
      let lanePage = null;
      for (const page of pages) {
        if ((await pageLaneName(page)) === expectedLane) {
          lanePage = page;
          break;
        }
      }

      const present = Boolean(lanePage && isMarketRoute(lanePage.url(), market));
      let probe = { healthy: false, status: null, gate: false };
      let error = false;
      if (present) {
        try { probe = await probeMarketLane(context, market); }
        catch { error = true; }
      }
      results.push({ market: market.toUpperCase(), lane: expectedLane, ...probe, error, url: lanePage ? safePageIdentity(lanePage.url()) : 'missing' });
    }

    for (const result of results) {
      console.log(`[preqa2-health] ${result.healthy ? 'PASS' : 'FAIL'} · ${result.market} · ${result.lane} · ${result.url} · fresh GET ${result.status ?? 'unproven'}${result.gate ? ' · WMC gate' : ''}${result.error ? ' · navigation failed' : ''}`);
    }

    const failed = results.filter((result) => !result.healthy);
    if (failed.length) {
      throw new Error(`${failed.length} PreQA2 market lane(s) missing or fresh access unproven: ${failed.map((item) => item.market).join(', ')}. No authentication renewal was attempted.`);
    }

    console.log(`[preqa2-health] READY · ${results.length}/${results.length} PreQA2 market lanes passed fresh navigation on the shared WMC/CDP context. S2 cart/API health is separate.`);
  } finally {
    await browser.close().catch(() => {});
  }
}

main().catch((error) => {
  console.error(`[preqa2-health] FAILED · ${String(error.message || error).split('\n')[0]}`);
  process.exitCode = 1;
});
