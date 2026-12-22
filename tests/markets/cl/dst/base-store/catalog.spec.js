import { test, expect } from '@playwright/test';
import search from '../../../../../flows/co/searchFacets.cjs';
import facet from '../../../../../flows/cl/dstCapacityFacet.cjs';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24788 @dst @cl @base-store @p2 - Facets/Filter on PLP", async ({ browser }, info) => {
  if (process.env.DST_ENVIRONMENT === 'S2' && !process.env.DST_CL_PLP_URL) {
    // Zephyr permits a guest. The listing and both observations stay in PreQA2 CL.
    return search.withSearchTab(async tab => {
      const current = () => tab.read(search.listing);
      await tab.openListing('refrigerador');
      let before, selection;
      await expect.poll(async () => {
        before = await current();
        selection = facet.selectCapacity(before);
        return selection;
      }, { timeout: 60000, message: 'An enabled CL capacity must match a visible product before filtering' }).not.toBeNull();
      // Separate defect: the historical 723 L facet returned RF27CG5410B1ZS
      // at 719 L. This case does not establish a fix for other capacities.
      await info.attach('cl-filter-selection', {
        body: JSON.stringify({ selection, before }), contentType: 'application/json',
      });
      await info.attach('cl-listing', { body: await tab.screenshot(), contentType: 'image/png' });
      await tab.selectFacet(selection.capacity);
      let after;
      try {
        await expect.poll(async () => {
          after = await current();
          return facet.matchesSelection(selection, after);
        }, { timeout: 30000, message: 'All CL products must match ' + selection.capacity + ' and retain ' + selection.sku })
          .toBe(true);
      } finally {
        await info.attach('cl-filtered', { body: await tab.screenshot(), contentType: 'image/png' });
        await info.attach('cl-filter-counts', {
          body: JSON.stringify({ source: 'PreQA2 CL', initial: before.count, selection, ...after }),
          contentType: 'application/json',
        });
      }
    }, 'cl');
  }
  await runDstStaticCase(browser, info, {"id": "SAM-24788", "market": "CL", "store": "BASE_STORE", "kind": "facets"});
});

test("SAM-24790 @dst @cl @base-store @p1 - Able to add to Cart from PDP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24790", "market": "CL", "store": "BASE_STORE", "kind": "pdp-add"});
});
