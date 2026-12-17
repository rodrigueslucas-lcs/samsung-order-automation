import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';
import { provePeFacets } from '../../../../../flows/smb/dstPeFacets';

test.describe.configure({ timeout: 420000 });

test("SAM-25059 @dst @pe @base-store @p2 - Facets/Filter on PLP", async ({ browser }, info) => {
  if (process.env.DST_ENVIRONMENT === 'S2' && !process.env.DST_PE_PLP_URL) {
    await provePeFacets(info);
    return;
  }
  await runDstStaticCase(browser, info, {"id": "SAM-25059", "market": "PE", "store": "BASE_STORE", "kind": "facets"});
});

test("SAM-25061 @dst @pe @base-store @p1 - Able to add to Cart from PDP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25061", "market": "PE", "store": "BASE_STORE", "kind": "pdp-add"});
});
