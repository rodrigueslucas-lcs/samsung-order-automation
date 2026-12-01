import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24788 @dst @cl @base-store @p2 - Facets/Filter on PLP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24788", "market": "CL", "store": "BASE_STORE", "kind": "facets"});
});

test("SAM-24790 @dst @cl @base-store @p1 - Able to add to Cart from PDP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24790", "market": "CL", "store": "BASE_STORE", "kind": "pdp-add"});
});
