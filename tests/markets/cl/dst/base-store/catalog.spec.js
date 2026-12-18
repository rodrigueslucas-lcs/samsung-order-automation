import { test, expect } from '@playwright/test';
import search from '../../../../../flows/co/searchFacets.cjs';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24788 @dst @cl @base-store @p2 - Facets/Filter on PLP", async ({ browser }, info) => {
  if (process.env.DST_ENVIRONMENT === 'S2' && !process.env.DST_CL_PLP_URL) {
    // Zephyr permits a guest. The listing and both observations stay in PreQA2 CL.
    return search.withSearchTab(async tab => {
      const current = () => tab.read(search.listing);
      await tab.openListing('refrigerador');
      await expect.poll(current, { timeout: 60000 }).toMatchObject({
        left: true, checked: false, capacity: expect.stringMatching(/^\d+\s*L$/i),
      });
      const before = await current();
      expect(before.count).toBeGreaterThan(1);
      await info.attach('cl-listing', { body: await tab.screenshot(), contentType: 'image/png' });
      await tab.selectFacet(before.capacity);
      let after;
      try {
        await expect.poll(async () => {
          after = await current();
          if (!after?.checked || after.capacity !== before.capacity || after.count < 1 ||
              after.count >= before.count || after.capacities.length !== after.count) return null;
          return after.capacities.filter(value => value !== before.capacity);
        }, { timeout: 30000, message: 'All CL products must match the selected ' + before.capacity })
          .toEqual([]);
      } finally {
        await info.attach('cl-filtered', { body: await tab.screenshot(), contentType: 'image/png' });
        await info.attach('cl-filter-counts', {
          body: JSON.stringify({ source: 'PreQA2 CL', initial: before.count, ...after }),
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
