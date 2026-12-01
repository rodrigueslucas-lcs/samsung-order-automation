import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24839 @dst @cl @epp @p2 - Facets/Filter on PLP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24839", "market": "CL", "store": "EPP", "kind": "facets"});
});

test("SAM-24840 @dst @cl @epp @p1 - Able to add to Cart from PDP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24840", "market": "CL", "store": "EPP", "kind": "pdp-add"});
});
