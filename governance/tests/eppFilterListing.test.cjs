const test = require('node:test');
const assert = require('node:assert/strict');
const { nativeListings } = require('../../utils/eppFilterListing.cjs');

for (const [market, programme] of [['mx','pymesmx'], ['co','co_epp_agre']]) {
  test(market + ' facets use only native staging programme links', () => {
    const rootUrl = new URL('https://stg2.shop.samsung.com/' + market + '/multistore/' + programme + '/' + programme + '/');
    const invalid = [
      rootUrl.href + 'p/PHONE',
      rootUrl.href + 'c/phones?access=private',
      rootUrl.href + 'cart',
      rootUrl.href.replace('stg2.', '') + 'c/phones',
      'https://www.samsung.com/' + market + '/multistore/' + programme + '/finder.smartphones/',
      rootUrl.href.replace('stg2.', 'stg.') + 'c/phones',
      rootUrl.origin + '/' + market + '/c/phones',
      rootUrl.href.replace(programme, 'other_programme') + 'c/phones',
      'https://p6-pre-qa2.samsung.com/' + market + '/aisearch/'
    ];
    const rejected = nativeListings(invalid, { rootUrl });
    assert.equal(rejected.listing, null);
    assert.equal(rejected.counts.production, 2);
    assert.equal(rejected.counts.categories, 0);
    assert.doesNotMatch(JSON.stringify(rejected.counts), /private|https/);
    const allowed = rootUrl.href + 'c/phones';
    const proof = nativeListings([...invalid, allowed, allowed], { rootUrl });
    assert.equal(proof.listing.href, allowed);
    assert.equal(proof.counts.categories, 1);
    const nativeFinder = rootUrl.href + 'finder.smartphones/';
    assert.equal(nativeListings([nativeFinder], { rootUrl }).listing.href,nativeFinder);
  });
}
