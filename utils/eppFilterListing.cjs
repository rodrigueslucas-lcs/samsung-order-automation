const { assertStoreRoute } = require('./eppBusinessAssertions.cjs');

function nativeListings(links, config) {
  const root = config.rootUrl;
  const found = new Map();
  const counts = { total: links.length, production: 0, sameProgramme: 0, categories: 0 };
  for (const href of links) {
    let url;
    try { url = new URL(href); } catch { continue; }
    if (['www.samsung.com', 'shop.samsung.com', 'samsung.com'].includes(url.hostname)) counts.production++;
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname) || url.username || url.password) continue;
    counts.sameProgramme++;
    const relative = url.pathname.slice(root.pathname.length);
    if (url.search || url.hash || !/^(?:(?:c|category|catalog|products)\/[a-z0-9_\/-]+|finder\.[a-z0-9_-]+\/?)$/i.test(relative)) continue;
    found.set(url.href, url);
  }
  counts.categories = found.size;
  return { listing: found.values().next().value || null, counts };
}

async function discover(page, config, info) {
  assertStoreRoute(page.url(),config);
  const links = await page.locator('a[href]').evaluateAll(nodes => nodes.map(a => a.href));
  const { listing, counts } = nativeListings(links, config);
  await info.attach('EPP catalogue link inventory', {
    contentType: 'application/json',
    body: JSON.stringify({market:config.market, environment:config.environment, program:config.program,
      source:page.url() === config.rootUrl.href ? 'home' : 'pdp', ...counts})
  });
  return listing;
}
module.exports = { discover, nativeListings };
