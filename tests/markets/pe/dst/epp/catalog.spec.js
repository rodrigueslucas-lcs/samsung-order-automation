import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-25112 @dst @pe @epp @p2 - Facets/Filter on PLP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25112", "market": "PE", "store": "EPP", "kind": "facets"});
});

test("SAM-25113 @dst @pe @epp @p1 - Able to add to Cart from PDP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-25113", "market": "PE", "store": "EPP", "kind": "pdp-add"});
});
