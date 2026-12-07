function shoppingFeedUrl(market, environment, env = process.env) {
  if (!['MX','PE','CO','CL'].includes(market) || !['S1','S2'].includes(environment)) throw new Error('DST_FEED_SCOPE_NOT_APPROVED');
  const raw = env[`DST_${market}_GOOGLE_FEED_URL`];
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
function shoppingFeedProof(xml) {
  if (typeof xml !== 'string' || /<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('DST_FEED_XML_INVALID');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || !['rss','RDF','feed'].includes(doc.documentElement.localName)) throw new Error('DST_FEED_XML_INVALID');
  const items = [...doc.getElementsByTagName('item'), ...doc.getElementsByTagNameNS('*','entry'), ...doc.getElementsByTagName('product')];
  if (!items.length) throw new Error('DST_FEED_PRODUCTS_REQUIRED');
  const namespace = 'http://base.google.com/ns/1.0';
  for (const item of items) {
    const image = item.getElementsByTagNameNS(namespace,'image_link');
    if (image.length !== 1) throw new Error('DST_FEED_IMAGE_LINK_REQUIRED');
    let url; try { url = new URL(image[0].textContent.trim()); } catch { throw new Error('DST_FEED_IMAGE_LINK_INVALID'); }
    if (!['http:','https:'].includes(url.protocol) || !url.hostname || url.username || url.password) throw new Error('DST_FEED_IMAGE_LINK_INVALID');
    const description = [...item.children].find(node => ['description','summary'].includes(node.localName) && ['',namespace,'http://purl.org/rss/1.0/','http://www.w3.org/2005/Atom','http://purl.org/atom/ns#'].includes(node.namespaceURI || ''));
    if (!description || !description.textContent.replace(/<[^>]*>/g,'').trim()) throw new Error('DST_FEED_DESCRIPTION_REQUIRED');
  }
  return { products: items.length, imageLinks: items.length, descriptions: items.length };
}

module.exports = { shoppingFeedUrl, shoppingFeedProof };
