function shoppingFeedUrl(market, environment, env = process.env) {
  if (!['MX','PE','CO','CL'].includes(market) || !['S1','S2'].includes(environment)) throw new Error('DST_FEED_SCOPE_NOT_APPROVED');
  // Each docs/smb_priority_templates/STG-XX-Smoke-Test-Template.md names
  // this operation in its first row. S1 still requires an approved override.
  const raw = env[`DST_${market}_GOOGLE_FEED_URL`] ||
    (environment === 'S2' && `https://stg2.shop.samsung.com/${market.toLowerCase()}/googleShoppingFeed`);
  if (!raw) throw new Error('DST_APPROVED_GOOGLE_FEED_URL_REQUIRED');
  let url; try { url = new URL(raw); } catch { throw new Error('DST_FEED_SCOPE_NOT_APPROVED'); }
  const hosts = [environment === 'S2' ? 'stg2.shop.samsung.com' : 'stg.shop.samsung.com', `${environment.toLowerCase()}-smb-api-cdn.ecom-stg.samsung.com`, `${environment.toLowerCase()}-api-cdn.ecom-stg.samsung.com`];
  const country = market.toLowerCase();
  const bound = url.pathname.split('/').includes(country) || ['baseSite','site','country'].some(key => url.searchParams.get(key) === country);
  if (url.protocol !== 'https:' || !hosts.includes(url.hostname) || url.port || url.username || url.password || url.hash || !bound || !/googleShoppingFeed/i.test(url.pathname) || [...url.searchParams.keys()].some(key => /token|password|session|auth|secret|saml/i.test(key))) throw new Error('DST_FEED_SCOPE_NOT_APPROVED');
  return url.href;
}

// Executed in an empty, owned browser document for the native XML parser.
// No feed markup is inserted into the page and no image link is requested.
function shoppingFeedProof(input) {
  const xml = typeof input === 'string' ? input : input?.xml;
  if (typeof xml !== 'string' || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('DST_FEED_XML_INVALID');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || !['rss','RDF','feed'].includes(doc.documentElement.localName)) throw new Error('DST_FEED_XML_INVALID');
  const items = [...doc.getElementsByTagName('item'), ...doc.getElementsByTagNameNS('*','entry'), ...doc.getElementsByTagName('product')];
  if (!items.length) throw new Error('DST_FEED_PRODUCTS_REQUIRED');
  const namespace = 'http://base.google.com/ns/1.0';
  const counts = { products: items.length, imageLinks: 0, descriptions: 0 };
  const invalid = new Map();
  function record(code, item) {
    const sample = invalid.get(code) || { count: 0, examples: [] };
    const sku = item.getElementsByTagNameNS(namespace, 'id')[0]?.textContent.trim();
    sample.count++;
    if (sample.examples.length < 3 && /^[\w./-]{1,48}$/.test(sku || '')) sample.examples.push(sku);
    invalid.set(code, sample);
  }
  for (const item of items) {
    const image = item.getElementsByTagNameNS(namespace,'image_link');
    if (image.length !== 1) record('DST_FEED_IMAGE_LINK_REQUIRED', item);
    else {
      let url;
      try { url = new URL(image[0].textContent.trim()); } catch { url = null; }
      if (!url || !['http:','https:'].includes(url.protocol) || !url.hostname || url.username || url.password)
        record('DST_FEED_IMAGE_LINK_INVALID', item);
      else counts.imageLinks++;
    }
    const description = [...item.children].find(node => ['description','summary'].includes(node.localName) && ['',namespace,'http://purl.org/rss/1.0/','http://www.w3.org/2005/Atom','http://purl.org/atom/ns#'].includes(node.namespaceURI || ''));
    if (!description || !description.textContent.replace(/<[^>]*>/g,'').trim()) record('DST_FEED_DESCRIPTION_REQUIRED', item);
    else counts.descriptions++;
  }
  if (invalid.size) {
    const report = { ...counts, errors: Object.fromEntries(invalid) };
    // The runner needs the sanitized report before it fails the test.
    if (input?.reportErrors === true) return report;
    throw new Error(JSON.stringify(report));
  }
  return counts;
}

module.exports = { shoppingFeedUrl, shoppingFeedProof };
