import { test } from '@playwright/test';
import { runDstStaticCase } from '../../../../../flows/smb/dstStaticExpansion';

test.describe.configure({ timeout: 420000 });

test("SAM-24929 @dst @co @epp @p1 - Facets/Filter on PLP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24929", "market": "CO", "store": "EPP", "kind": "facets"});
});

test("SAM-24930 @dst @co @epp @p1 - Able to add to Cart from PDP", async ({ browser }, info) => {
  await runDstStaticCase(browser, info, {"id": "SAM-24930", "market": "CO", "store": "EPP", "kind": "pdp-add"});
});
